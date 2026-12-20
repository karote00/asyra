import { compileTypes } from '../../ci/execution/compiler.mjs'
import { bundle } from '../../ci/execution/bundler.mjs'
import { fileLinks } from '../../ci/operations/syntax.mjs'
import { runVitest, verifyVitest } from '../../ci/execution/vitest.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { buildStore } from '../../ci/execution/build-store.mjs'
import test from 'node:test'
import path from 'node:path'
import assert from 'node:assert/strict'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { identity } from './plan-examples.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { executeGroup, collectGroups } from '../../ci/execution/group.mjs'

const sim = 'apps/asyra-sim/src/analysis/methods/__tests__/'
const deferred = [
  'fresh-witness-source-work',
  'representative-work',
  'witnessed-zero-source-work'
].map((name) => sim + name + '.test.ts')
const ordinary = [
  sim + 'heavy-test-progress.test.ts',
  'apps/asyra-fieldscope/src/ui/__tests__/camera-flight.test.tsx',
  'packages/utils/src/helpers/__tests__/own-property.test.ts'
]

test('Sim keeps weekly proofs deferred for ordinary dependency changes and selects the exact edited proof', () => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const api = resourceIndex({ ...inventory, platform: process.platform })
  const files = new Set()

  for (const name of deferred) {
    for (const f of graph.inputs('test:' + name)) {
      files.add(f)
    }
  }

  const source = inventory.select({ inputs: [...files] })

  for (const f of deferred) {
    for (const id of graph.order(['test:' + f])) {
      for (const resource of api.resources(graph.operation(id))) {
        inventory.select(resource.material)
      }
    }
  }

  const base = { entries: new Map(Object.entries(source.entries)) }
  const selected = graph.order(deferred.map((f) => 'test:' + f))
  const filtered = {
    ...graph,

    ids: () => selected
  }

  const dispatch = (path, event = 'pr') =>
    planCandidate({
      identity: {
        ...identity(),
        event,
        ...(event === 'weekly'
          ? { period: '2026-12-13', domain: 'scheduled' }
          : {})
      },

      collect: () => ({
        base,
        current: {
          entries: new Map(base.entries).set(path, {
            mode: '100644',
            oid: blobId(Buffer.from('changed'))
          })
        }
      }),

      history: {
        complete: true,
        records: [],

        authenticate: () => false
      },

      read: (_, file) => inventory.read(file),

      compile: () => filtered,

      tools: api.resources
    }).required.filter((id) => id.startsWith('test:'))

  const helper = sim + 'heavy-test-progress.ts'

  assert.deepEqual(dispatch(helper), [])
  for (const file of deferred) {
    assert.deepEqual(dispatch(file), ['test:' + file])
  }

  assert.deepEqual(
    dispatch(helper, 'weekly'),
    deferred.map((file) => 'test:' + file).sort()
  )
})

test('exact Sim, FieldScope and direct Vitest executions retain verified case evidence across pushes', async (t) => {
  const inventory = workingSource()
  const parent = testFolder(t)
  const catalog = sourceOperations(inventory)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const ops = ordinary.map((f) => catalog.operation('test:' + f))
  const source = inventory.select({ inputs: [] })

  for (const op of ops) {
    assert.deepEqual(op.needs, [])
    inventory.select(op)
    inventory.select(registry.resources(op)[0].material)
  }

  const base = { entries: new Map(Object.entries(source.entries)) }
  const filtered = {
    ...catalog,

    ids: () => ops.map((op) => op.id)
  }
  const records = []
  const saved = new Map()
  const updates = new Map()
  const installed = new Map()

  for (let step = 0; step < 3; step++) {
    if (step === 0) {
      for (const file of ordinary) {
        updates.set(file, Buffer.from(inventory.read(file) + '\n'))
      }
    }

    if (step === 1) {
      updates.set(
        ordinary[0],
        Buffer.from(inventory.read(ordinary[0]) + '\n\n')
      )
    }

    const entries = new Map(base.entries)

    for (const [file, data] of updates) {
      entries.set(file, {
        mode: '100644',
        oid: blobId(data),
        size: data.length
      })
    }

    const plan = planCandidate({
      identity: identity(step + 1),

      collect: () => ({ base, current: { entries } }),

      history: {
        complete: true,
        records,

        authenticate: (r) => records.includes(r)
      },

      read: (_, file) => inventory.read(file),

      compile: () => filtered,

      tools: registry.resources
    })

    assert.deepEqual(
      [...plan.execute].sort(),
      [ordinary, [ordinary[0]], []][step].map((f) => 'test:' + f).sort()
    )
    const results = await Promise.all(
      plan.groups.map(({ id }) =>
        executeGroup(plan, id, {
          parent,

          source: (file) => updates.get(file) ?? source.bytes(file),

          cache: path.resolve('.yarn/cache'),
          installations: {
            restore: (r) => installed.get(r.key),

            save: (r) => installed.set(r.key, r),

            authenticate: (r) => installed.get(r.key) === r
          }
        })
      )
    )

    const accept = (groups, load = (proof) => saved.get(proof.digest)) =>
      collectGroups(plan, groups, {
        current: plan.identity,

        authenticate: () => true,

        originals: {
          authenticate: () => true,

          load
        }
      })

    const receipt = accept(results)

    for (const result of results) {
      for (const report of result.reports) {
        const { observed } = report

        saved.set(digest(report), report)
        assert.ok(observed.finished.length)
        if (report.id.startsWith('test:apps/')) {
          assert.ok(observed.supervisor.reaped)
          assert.equal(observed.supervisor.child, observed.pid)
          const bad = structuredClone(results)

          bad
            .flatMap((g) => g.reports)
            .find((r) => r.id === report.id).observed.supervisor.reaped = false
          assert.throws(() => accept(bad))
        } else {
          assert.equal(observed.supervisor, undefined)
        }
      }
    }

    if (step === 1) {
      assert.deepEqual(
        results.flatMap((r) => r.effects.map((e) => e.action)),
        ['restore']
      )
    }

    if (step === 2) {
      assert.deepEqual(results, [])
      assert.throws(() =>
        accept([], (p) => {
          const r = structuredClone(saved.get(p.digest))

          r.observed.finished.pop()

          return r
        })
      )
    }

    t.diagnostic(
      JSON.stringify(
        results.flatMap((r) =>
          r.reports.map((s) => [s.id, s.observed.finished.length])
        )
      )
    )
    records.push(receipt)
  }
})

test('the simulation proof channel requires an actual final receipt before accepting otherwise passing tests', async (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const sample = graph.operation('test:' + ordinary[0])
  const target = deferred[1]
  const { args, roots, change, id } = graph.operation('test:' + target)
  const source = inventory.select({ inputs: [...sample.inputs, target] })
  const [{ material }] = registry.resources(sample)

  inventory.select(material)
  const tool = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  }).prepare(material)

  // Keep the real supervisor, transfer pipe and progress owner. The fixture
  // substitutes one deterministic query for the scheduled geometry workload.
  async function probe(send) {
    const code = [
      "import {it} from 'vitest'",
      "import {supervisedTestProgress} from './heavy-test-progress'",
      'const progress=supervisedTestProgress()',
      "it('emits a complete query',()=>{progress.stage('fixture');progress.complete();" +
        (send ? 'progress.finish(1)' : '') +
        '})'
    ].join('\n')
    const operation = {
      ...sample,
      args,
      roots,
      change,
      id,
      inputs: sample.inputs.map((f) => (f === ordinary[0] ? target : f)),
      cases: fileLinks(target, code).vitestCases
    }
    const item = {
      operation,
      key: digest(operation),
      tools: [tool.key]
    }
    const report = await runVitest({
      item,
      parent,
      tool,
      source: {
        ...source,

        bytes: (file) =>
          file === target ? Buffer.from(code) : source.bytes(file)
      },
      archive: buildStore()
    })

    assert.equal(report.observed.supervisor.progress.completed, 1)
    const forged = structuredClone(report)

    forged.observed.supervisor.progress.completed = 0
    assert.throws(() => verifyVitest(item, forged))
  }

  await probe(true)
  await assert.rejects(() => probe(false), /RuntimeError/)
})

test('a typed SDK and its App consume the exact source exports without building or restoring a phantom dist', async (t) => {
  const inventory = workingSource()
  const parent = testFolder(t)
  const graph = sourceOperations(inventory)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })
  const archive = buildStore()
  const sdk = 'sdk/fieldscope'
  const app = 'apps/asyra-fieldscope'
  const testIds = [
    'test:' + sdk + '/__tests__/farm-document.test.ts',
    'test:' + app + '/src/domain/__tests__/tube-frame.test.ts'
  ]
  const roots = [
    ...testIds,
    'typecheck:' + sdk + '/tsconfig.json',
    'typecheck:' + app + '/tsconfig.json',
    'build:' + app
  ]
  const executed = []

  for (const id of graph.order(roots)) {
    const operation = graph.operation(id)

    assert.notEqual(id, 'build:' + sdk)
    assert.ok(!operation.inputs.some((f) => f.startsWith(sdk + '/dist/')))
    inventory.select(operation)
    const [{ material }] = registry.resources(operation)

    inventory.select(material)
    const tool = store.prepare(material)
    const item = {
      key: digest(operation),
      operation,
      tools: [tool.key]
    }
    const request = { item, parent, source, tool, archive }

    t.diagnostic(id)
    if (testIds.includes(id)) {
      assert.deepEqual(operation.roots[0], id.slice(5))
      const report = await runVitest(request)

      assert.ok(report.observed.finished.length > 0)
      assert.deepEqual(report.observed.workers.length, 1)
    } else if (operation.tool === 'vite') {
      const result = bundle(request)

      if (id === 'build:' + app) {
        assert.ok(
          result.observed.modules.some((f) => f.startsWith(sdk + '/src/'))
        )
      }
    } else {
      compileTypes(request)
    }

    executed.push(id)
  }

  assert.equal(new Set(executed).size, executed.length)
  assert.deepEqual(
    executed.filter((id) => roots.includes(id)).sort(),
    roots.sort()
  )
})
