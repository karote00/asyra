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
      result.stderr
    )
    const report = verifyNode(op, result)

    assert.deepEqual(
      report.launches.filter((p) => p.probe).map((e) => e.probe),
      probes
    )
    if (!probes.length) {
      continue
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

test('Node dispatch delivers approved probes and verifies the original broker record again on reuse', (t) => {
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
  const result = first.groups.map((g) =>
    executeGroup(first, g.id, { parent, source: source.bytes })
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
