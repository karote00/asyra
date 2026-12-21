import { permissions, runtimeReadFlags } from '../../ci/execution/grants.mjs'
import { vectorWorker } from '../../ci/execution/vtracer-worker.mjs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { prettierWorker } from '../../ci/execution/prettier-worker.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { probesFor } from '../../ci/execution/node-probes.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'

test('Linux tool probes are exact, read-only and restricted to their runtime', () => {
  const files = (tools, platform = 'linux') =>
    permissions(tools, undefined, platform).runtimeFiles

  const vite = {
    '/usr/bin/ldd': 'read',
    '/proc/version': 'read',
    '/proc/sys/fs/binfmt_misc/WSLInterop': 'probe',
    '/run/WSL': 'probe'
  }
  const sharp = { '/proc/self/exe': 'read', '/usr/bin/ldd': 'read' }

  assert.deepEqual(files(['sharp']), sharp)
  assert.deepEqual(files(['vite']), vite)
  assert.deepEqual(files(['@tailwindcss/vite']), sharp)
  assert.deepEqual(
    runtimeReadFlags(['vite', 'sharp'], 'linux'),
    Object.keys({ ...vite, ...sharp }).map((file) => '--allow-fs-read=' + file)
  )
  assert.deepEqual(runtimeReadFlags(['vite', 'sharp'], 'darwin'), [])
  assert.deepEqual(files(['vitest']), vite)
  assert.deepEqual(files(['sharp', 'vite']), { ...vite, ...sharp })
  assert.deepEqual(files(['vitest', 'sharp'], 'darwin'), {})
  for (const tools of [
    [],
    ['typescript'],
    ['eslint'],
    ['@visioncortex/vtracer']
  ]) {
    assert.deepEqual(files(tools), {})
  }
})

test('source-only drawing and submission checks do not load browser adapters, runtime or graphics tools', () => {
  const graph = sourceOperations(workingSource())

  for (const suffix of [
    'test-data/ai-drawing/__tests__/drawing-framing',
    '__tests__/test-entrypoints',
    '__tests__/conversation-contract-docs',
    '__tests__/taipei-101-live-contract'
  ]) {
    const op = graph.operation('test:apps/asyra-design/' + suffix + '.test.mjs')

    assert.deepEqual(op.tools, [], suffix)
    assert.ok(
      !op.inputs.some(
        (file) =>
          file.endsWith('runtime-access.ts') ||
          file.startsWith('packages/core/')
      ),
      suffix
    )
  }
})

test('tool-backed Node cases execute with the exact prepared resources and no implicit project install', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const rows = graph
    .ids()
    .map((id) => graph.operation(id))
    .filter(
      (o) =>
        o.runner === 'node' &&
        o.tools.length &&
        !o.calls.length &&
        !o.needs.length
    )
  const demanded = new Set()
  const source = inventory.select({ inputs: [], presence: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })
  let count = 0

  for (const op of rows) {
    const [{ kind, material }] = registry.resources(op)

    assert.equal(kind, 'tools')
    assert.equal(material.kind, 'installation')
    inventory.select({ ...material, presence: [] })
    inventory.select(op)
    demanded.add(material.key)
    const ready = store.prepare(material)

    assert.throws(() => isolatedNode(op, source, parent), /tools/i)
    assert.throws(
      () => isolatedNode(op, source, parent, { ...ready }),
      /tools/i
    )
    const result = isolatedNode(op, source, parent, ready)
    const observed = verifyNode(op, result, ready)

    // A dependency can spawn a child even when the test has no direct calls.
    const probes = probesFor(op.args[1])

    assert.deepEqual(
      observed.launches.map(({ runner, probe }) => runner ?? probe),
      ['node', ...(probes ? ['fixture-broker', ...probes] : [])],
      op.id
    )
    for (const [file, kind] of [
      ['/proc/self/environ', 'read'],
      ['/proc/self/exe', 'module'],
      ['/usr/bin/ldd', 'write'],
      ['/proc/sys/fs/binfmt_misc/WSLInterop', 'read']
    ]) {
      const forged = structuredClone(result)

      forged.events.splice(1, 0, { type: 'access', file, kind })
      assert.throws(() => verifyNode(op, forged, ready))
    }

    if (op.id.endsWith('eslint-readability.test.mjs')) {
      assert.equal(observed.threads.length, 1)
      assert.equal(observed.threads[0].tool, 'eslint-plugin-prettier')
      assert.equal(observed.cases.length, 74)
    }

    assert.throws(() =>
      verifyNode(op, result, { ...ready, key: '0'.repeat(64) })
    )
    for (const type of ['addon', 'thread', 'compiler']) {
      const index = result.events.findIndex((event) => event.type === type)

      if (index < 0) {
        continue
      }

      const changed = structuredClone(result)
      const [removed] = changed.events.splice(index, 1)

      if (type !== 'addon' || !changed.events.some((e) => e.type === type)) {
        assert.throws(() => verifyNode(op, changed, ready))
      }

      changed.events.splice(index, 0, removed, removed)
      assert.throws(() => verifyNode(op, changed, ready))
      const forged = structuredClone(result)

      Object.assign(forged.events[index], {
        program: 'invalid',
        file: 'outside/injected.node',
        aliases: { missing: 'no' }
      })
      assert.throws(() => verifyNode(op, forged, ready))
    }

    count += observed.cases.length
  }

  assert.ok(rows.some((o) => o.id.endsWith('social-preview.test.mjs')))
  assert.ok(rows.some((o) => o.id.endsWith('eslint-readability.test.mjs')))
  assert.equal(store.effects.length, demanded.size)
  t.diagnostic(
    rows.length +
      ' processes with ' +
      count +
      ' cases and ' +
      demanded.size +
      ' installations'
  )
})

test('the formatter worker rejects process arguments, alternate loaders, entry changes and unverified code', (t) => {
  const root = path.resolve('node_modules')
  const url = pathToFileURL(
    path.join(root, 'eslint-plugin-prettier', 'worker.mjs')
  )
  const options = { eval: false, workerData: {}, execArgv: [''] }
  const previous = process.env.TOOL_ROOT

  t.after(() => {
    if (previous === undefined) {
      delete process.env.TOOL_ROOT
    } else {
      process.env.TOOL_ROOT = previous
    }
  })
  process.env.TOOL_ROOT = root
  assert.equal(prettierWorker([url, options]), true)
  for (const change of [
    { eval: true },
    { execArgv: ['--import', 'another.mjs'] },
    { workerData: { pnpLoaderPath: 'unplanned.cjs' } },
    { env: {} }
  ]) {
    assert.equal(prettierWorker([url, { ...options, ...change }]), false)
  }

  assert.equal(
    prettierWorker([pathToFileURL(path.join(root, 'another.mjs')), options]),
    false
  )
  assert.equal(prettierWorker([url, options], '0'.repeat(64)), false)
})

test('the vector worker admits only the reviewed script and exact installed entry with transferred bytes', () => {
  const program = 'void 0'
  const contract = {
    tool: '@visioncortex/vtracer',
    program: createHash('sha256').update(program).digest('hex')
  }
  const bytes = new ArrayBuffer(8)
  const root = path.resolve('node_modules')
  const modulePath = path.join(root, contract.tool, 'index.js')
  const options = {
    workerData: { modulePath, bytes, options: {} },
    eval: true,
    transferList: [bytes]
  }
  const [, approved] = vectorWorker([program, options], contract, root)

  assert.deepEqual(approved.execArgv, [
    '--permission',
    '--allow-fs-read=' + path.dirname(modulePath)
  ])
  assert.deepEqual(approved.env, {})
  assert.throws(() => vectorWorker([program + ' ', options], contract, root))
  for (const edit of [
    {
      workerData: { ...options.workerData, modulePath: modulePath + '.other' }
    },
    { transferList: [bytes.slice(0)] },
    { env: {} },
    { eval: false },
    { execArgv: [] }
  ]) {
    assert.throws(() =>
      vectorWorker([program, { ...options, ...edit }], contract, root)
    )
  }
})
