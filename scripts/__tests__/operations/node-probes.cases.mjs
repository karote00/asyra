import { planCandidate } from '../../ci/planning/plan.mjs'
import { identity, ref } from './plan-examples.mjs'
import { executeGroup, collectGroups } from '../../ci/execution/group.mjs'
import test from 'node:test'
import path from 'node:path'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import assert from 'node:assert/strict'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { testFolder, workingSource } from './worker-fixture.mjs'

const commands = new Map([
  [
    'scripts/__tests__/create-app-archive.test.mjs',
    ['starter-pack', 'starter-extract', 'starter-generate']
  ],
  ['scripts/__tests__/wait-for-http.test.mjs', []],
  [
    'apps/asyra-design/__tests__/app-environment.test.mjs',
    ['backend-environment']
  ],
  [
    'apps/asyra-design/scripts/__tests__/native-client-admission.test.mjs',
    ['node-version']
  ],
  ['scripts/__tests__/node-runtime-contract.test.mjs', ['yarn-version']]
])

test('readiness and runtime contracts execute only the exact probes they own', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)

  for (const [file, probes] of commands) {
    const op = graph.operation('test:' + file)

    assert.deepEqual(op.tools, [])
    if (!probes.length) {
      assert.deepEqual(op.calls, [])
    }

    const result = isolatedNode(op, inventory.select(op), parent)

    assert.equal(
      result.events.find((e) => e.type === 'summary')?.success,
      true,
      JSON.stringify(result.broker?.denied) + result.stderr
    )
    const report = verifyNode(op, result)

    assert.deepEqual(
      report.launches.filter((p) => p.probe).map((e) => e.probe),
      probes
    )
    if (!probes.length) {
      continue
    }

    if (probes[0] === 'starter-pack') {
      const source = inventory.select(op)

      for (const [find, replacement] of [
        ["'--ignore-scripts'", "'--foreground-scripts'"],
        ["'--package-manager=yarn'", "'--package-manager=npm'"],
        ["'tar',", "'yarn',"],
        ['cwd: testDirectory,', 'cwd: testDirectory, shell:true,']
      ]) {
        const denied = isolatedNode(
          op,
          {
            entries: source.entries,

            bytes: (name) =>
              name === file
                ? Buffer.from(
                    source.bytes(name).toString().replace(find, replacement)
                  )
                : source.bytes(name)
          },
          parent
        )

        assert.throws(() => verifyNode(op, denied))
        assert.ok(denied.events.some((e) => e.type === 'launch'))
      }
    }

    if (probes[0] === 'node-version') {
      const source = inventory.select(op)
      const fixture = {
        bytes: (name) =>
          name === file
            ? Buffer.from(
                source.bytes(name).toString() +
                  `
          import { execFileSync } from 'node:child_process'
          try {
            execFileSync(process.execPath,['-e','process.stdout.write("unexpected child")'],{stdio:'inherit'})
          } catch {}
        `
              )
            : source.bytes(name),

        entries: source.entries
      }
      const denied = isolatedNode(op, fixture, parent)

      assert.ok(
        denied.events.some(
          (e) => e.type === 'launch' && e.method === 'unplanned probe'
        )
      )
      assert.equal(denied.stdout, '')
      assert.throws(() => verifyNode(op, denied))
    }

    for (const mode of ['missing', 'duplicate', 'wrong', 'failed']) {
      const changed = structuredClone(result)
      const events = changed.events
      const index = events.findIndex((e) => e.type === 'probe')

      assert.ok(index > 0)
      if (mode === 'missing') {
        events.splice(index, 1)
      }

      if (mode === 'duplicate') {
        events.splice(index, 0, events[index])
      }

      if (mode === 'wrong') {
        events[index].probe = 'other'
      }

      if (mode === 'failed') {
        events[index].status = 1
      }

      assert.throws(() => verifyNode(op, changed))
    }
  }
})

test('Pages runs only the approved publication decision and package root check on current and obsolete local fixtures', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)
  const resources = resourceIndex({ ...inventory, platform: process.platform })
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    source,
    parent,
    cache: path.resolve('.yarn/cache')
  })

  for (const owner of ['app', 'site']) {
    const file = '.github/__tests__/' + owner + '-cloudflare.test.mjs'
    const op = graph.operation('test:' + file)
    const [{ material }] = resources.resources(op)

    inventory.select(material)
    inventory.select(op)
    const tools = store.prepare(material)
    const result = isolatedNode(op, source, parent, tools)

    assert.equal(
      result.events.find((e) => e.type === 'summary')?.success,
      true,
      result.stderr
    )
    const report = verifyNode(op, result, tools)

    assert.deepEqual(
      report.launches.filter((p) => p.probe).map((l) => l.probe),
      ['current', 'npm-prefix', 'obsolete']
    )
    assert.ok(Number.isSafeInteger(result.broker.pid))
    const proof = structuredClone(result)

    proof.broker.commands.pop()
    assert.throws(() => verifyNode(op, proof, tools))
    const input = op.inputs.find((f) =>
      f.endsWith(
        owner === 'site' ? 'site-cloudflare.yml' : 'cloudflare-app-delivery.yml'
      )
    )
    const injected = {
      entries: source.entries,

      bytes: (f) =>
        f === input
          ? Buffer.from(
              source
                .bytes(f)
                .toString()
                .replace(
                  'set -euo pipefail\n          current_sha=',
                  'echo unexpected\n          current_sha='
                )
            )
          : source.bytes(f)
    }
    const denial = isolatedNode(op, injected, parent, tools)

    assert.equal(denial.broker.commands.length, 0)
    assert.throws(() => verifyNode(op, denial, tools))
  }

  assert.equal(store.effects.filter((r) => r.action === 'install').length, 1)
})

test('Node dispatch delivers approved probes and verifies the original broker record again on reuse', async (t) => {
  const parent = testFolder(t)
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const targets = [
    'apps/asyra-design/__tests__/app-environment.test.mjs',
    'scripts/__tests__/release-sdk.test.mjs'
  ]
  const ids = targets.map((f) => 'test:' + f)
  const selected = {
    ...graph,

    ids: () => ids
  }

  for (const id of ids) {
    const op = selected.operation(id)

    assert.ok(op.calls.length)
    inventory.select(op)
  }

  const source = inventory.select({ inputs: [] })
  const base = { entries: new Map(Object.entries(source.entries)) }
  const current = { entries: new Map(base.entries) }

  for (const file of targets) {
    base.entries.set(file, { ...base.entries.get(file), oid: ref('prior') })
  }

  const records = []
  const history = {
    complete: true,
    records,

    authenticate: (r) => records.includes(r)
  }

  const plan = (run) =>
    planCandidate({
      identity: identity(run),
      history,

      collect: () => ({ base, current }),

      compile: () => selected
    })

  const first = plan(1)

  assert.deepEqual(first.required, ids)
  const result = await Promise.all(
    first.groups.map((g) =>
      executeGroup(first, g.id, { parent, source: source.bytes })
    )
  )

  const validate = (p, r, originals) =>
    collectGroups(p, r, {
      current: p.identity,

      authenticate: () => true,

      originals
    })

  records.push(validate(first, result))
  const reports = new Map(
    result.flatMap((r) => r.reports).map((r) => [r.id, r])
  )
  const broker = reports.get(ids[0]).observed.broker

  assert.equal(broker.commands.length, 1)
  assert.equal(reports.get(ids[1]).observed.broker, undefined)
  const next = plan(2)

  assert.deepEqual(next.groups, [])
  const originals = {
    load: (_, id) => reports.get(id),

    authenticate: () => true
  }

  assert.equal(validate(next, [], originals).conclusion, 'success')
  broker.commands.pop()
  assert.throws(() => validate(first, result))
  assert.throws(() => validate(next, [], originals))
})

test('generator commands are restricted to one CLI and reject a second install or mutated selection on replay', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const resources = resourceIndex({ ...inventory, platform: process.platform })
  const parent = testFolder(t)
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    source,
    parent,
    cache: path.resolve('.yarn/cache')
  })

  for (const [name, count, owner] of [
    ['app', 18, 'create-app/starter-app'],
    ['design', 1, 'create-app/asyra-design'],
    ['whiteboard', 1, 'create-app/asyra-whiteboard']
  ]) {
    const file = 'scripts/__tests__/create-' + name + '-cli.test.mjs'
    const op = graph.operation('test:' + file)
    const siblings = op.inputs.filter(
      (f) => f.startsWith('create-app/') && !f.startsWith(owner + '/')
    )

    assert.deepEqual(siblings, [])
    assert.ok(op.inputs.includes(owner + '/bin/index.js'))
    assert.deepEqual(
      graph
        .consumers(owner + '/bin/index.js')
        .filter(
          (k) =>
            k.startsWith('test:') &&
            /^create-\w+-cli\.test\.mjs$/.test(path.basename(k))
        ),
      ['test:' + file]
    )
    assert.deepEqual(op.tools, name === 'app' ? [] : ['inquirer'])
    inventory.select(op)
    const [{ material } = {}] = resources.resources(op)
    let tool

    if (material) {
      inventory.select(material)
      tool = store.prepare(material)
    }

    const result = isolatedNode(op, source, parent, tool)

    assert.equal(
      result.events.find((e) => e.type === 'summary')?.success,
      true,
      name + ' ' + JSON.stringify(result.broker) + result.stderr.slice(0, 1150)
    )
    const report = verifyNode(op, result, tool)

    assert.equal(report.launches.filter((p) => p.probe).length, count)
    const proof = structuredClone(result)

    proof.broker.commands.push(proof.broker.commands[0])
    assert.throws(() => verifyNode(op, proof, tool))
    const bad = isolatedNode(
      op,
      {
        entries: source.entries,

        bytes: (f) =>
          f !==
          (name === 'app' ? file : 'scripts/__tests__/editor-cli-fixture.mjs')
            ? source.bytes(f)
            : Buffer.from(
                source.bytes(f).toString().replace('process.execPath', "'yarn'")
              )
      },
      parent,
      tool
    )

    assert.throws(() => verifyNode(op, bad, tool))
  }
})

test('Changesets works in a private fixture with one version operation and no publishing or hidden Git calls', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)
  const file = 'scripts/__tests__/changeset-all-patch.test.mjs'
  const op = graph.operation('test:' + file)

  assert.deepEqual(op.tools, ['@changesets/cli'])
  const [{ material }] = resourceIndex({
    ...inventory,
    platform: process.platform
  }).resources(op)
  const source = inventory.select(op)

  inventory.select(material)
  const tool = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  }).prepare(material)
  const result = isolatedNode(op, source, parent, tool)

  assert.ok(
    result.events.find((e) => e.type === 'summary')?.success,
    JSON.stringify(result.broker) + result.stderr.slice(0, 1100)
  )
  assert.deepEqual(
    verifyNode(op, result, tool)
      .launches.filter((r) => r.probe)
      .map((r) => r.probe),
    ['version-init', 'version-apply']
  )
  for (const [before, after] of [
    ["'version'", "'other-action'"],
    ["['init', '-q']", "['status']"]
  ]) {
    const bad = isolatedNode(
      op,
      {
        entries: source.entries,

        bytes: (f) =>
          f === file
            ? Buffer.from(source.bytes(f).toString().replace(before, after))
            : source.bytes(f)
      },
      parent,
      tool
    )

    assert.ok(bad.broker.denied.length)
    assert.throws(() => verifyNode(op, bad, tool))
  }
})
