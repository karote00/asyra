import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceBoundary } from '../../ci/operations/boundary.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { dispatch } from '../../ci/planning/dispatch.mjs'
import { bucket } from '../../ci/hosted/materials.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { scheduleSummary, queueModel } from '../../ci/hosted/costs.mjs'
import { prepareWorkerTools } from '../../ci/hosted/jobs.mjs'
import { mainSource } from '../../ci/hosted/main-materials.mjs'
import { comparisonFor, comparisonFrom } from '../../ci/planning/comparison.mjs'
import { workerInputs } from '../../ci/execution/group.mjs'
import { resourceWindow } from '../../ci/execution/worker-resources.mjs'
import { syntaxIndex } from '../../ci/planning/syntax-index.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { fileLinks } from '../../ci/operations/syntax.mjs'
import {
  example,
  fixture,
  operation,
  identity,
  tree
} from './plan-examples.mjs'

test('resource windows sample each available counter file once per boundary and keep missing readings distinct from zero', () => {
  let reads = 0
  let total = 10

  function read(file) {
    reads++
    if (file.endsWith('cpu.stat')) {
      return 'usage_usec ' + total * 2 + '\nthrottled_usec 5\n'
    }

    if (file.endsWith('memory')) {
      throw new Error('Unavailable')
    }

    const value = file.endsWith('io') ? 30 - total : total

    return 'some avg10=0.01 total=' + value + '\nfull avg10=0.00 total=7\n'
  }

  const finish = resourceWindow(read, 'linux')

  total += 7
  assert.deepEqual(finish(), {
    cpuPressureUs: 7,
    memoryPressureUs: null,
    ioPressureUs: null,
    cgroupCpuUs: 14,
    throttledUs: 0
  })
  assert.ok(
    Object.values(resourceWindow(read, 'darwin')()).every((n) => n === null)
  )
  assert.equal(reads, 8)
})

test('source classification runs once per input per policy snapshot', () => {
  const policy = {
    browserChecks: { localTests: [] },
    workspaces: { manual: {} },
    supervised: {},
    repository: { release: [], ownerOnly: [] }
  }
  const checked = []

  const check = () =>
    sourceBoundary({ policy, discovery: {} }, (file) => checked.push(file))

  const first = check()

  assert.equal(first('app.ts'), false)
  assert.equal(first('app.ts'), false)
  assert.equal(first('e2e/login.ts'), true)
  assert.equal(first('e2e/login.ts'), true)
  policy.repository.release.push('app.ts')
  assert.equal(check()('app.ts'), true)
  assert.deepEqual(checked, ['app.ts', 'e2e/login.ts', 'app.ts'])
})

test('internal graph readers share a protected operation while public copies are isolated', () => {
  const graph = operationGraph({
    files: ['x'],
    declarations: [operation('check', ['x'])]
  })
  const first = graph.view('check')

  assert.equal(first, graph.view('check'))
  assert.throws(() => first.inputs.push('hidden'))
  graph.operation('check').inputs.pop()
  assert.deepEqual(graph.operation('check').inputs, ['x'])
})

function workload(n, runner = 'node') {
  const ids = Array.from({ length: n }, (_, i) => 'task-' + i)
  const items = Object.fromEntries(
    ids.map((id, i) => [
      id,
      {
        operation: { runner, owner: 'sample', needs: [] },
        resources: ['env-' + i],
        tools: ['env-' + i]
      }
    ])
  )

  return { ids, items }
}

test('small isolated tools share a job and large independent waves stay balanced and bounded', () => {
  const small = workload(5)

  assert.deepEqual(dispatch(small.ids, small.items), [
    { id: 'g0', operations: small.ids }
  ])
  const { ids, items } = workload(800, 'vitest')
  const groups = dispatch(ids, items)

  assert.equal(groups.length, 4)
  for (const group of groups) {
    assert.equal(group.operations.length, 200)
  }

  assert.deepEqual(groups.flatMap((g) => g.operations).sort(), [...ids].sort())
  assert.deepEqual(groups, dispatch(ids, items))
})

test('bulky outputs travel separately from small reusable products', () => {
  assert.equal(bucket({ kind: 'build', bytes: 1024 }), 'products')
  assert.equal(
    bucket({ kind: 'build', bytes: 40 * 1024 * 1024 }),
    'large-products'
  )
})

test('job clocks distinguish parallel runner demand from the last dependency and collector wait', () => {
  const job = (name, a, b) => ({
    name,
    started_at: new Date(a).toISOString(),
    completed_at: new Date(b).toISOString()
  })

  const jobs = [
    job('plan', 100, 300),
    job('worker (g0)', 310, 400),
    job('worker (g1)', 320, 380),
    job('validate', 408, 420)
  ]
  const result = scheduleSummary(jobs)

  assert.equal(result.elapsedMs, 320)
  assert.equal(result.workerMs, 150)
  assert.equal(result.workerSpanMs, 100)
  assert.equal(result.collectorWaitMs, 8)
  assert.equal(result.last, 'worker (g0)')
  assert.equal(scheduleSummary([jobs[0], jobs[3]]).workerMs, 0)
  assert.throws(() => scheduleSummary(jobs.concat(jobs[1])))
  assert.throws(() =>
    scheduleSummary([job('plan', 0, 200), job('validate', 100, 220)])
  )
})

test('bounded contention retains every request and reduces runner occupancy without starving later jobs', () => {
  const { ids, items } = workload(5)
  const grouped = dispatch(ids, items).map((g) => g.operations.length)

  for (const count of [1, 10, 50, 100, 500]) {
    const base = queueModel(count, [...ids.map(() => 1)], 4, 20)
    const current = queueModel(count, grouped, 4, 20)

    assert.equal(current.finished, count)
    assert.equal(base.finished, count)
    assert.equal(current.work, base.work)
    assert.ok(current.runnerTime < base.runnerTime)
    assert.ok(current.last <= base.last)
    // Later arrivals wait for a longer first job, but finish in the same turn.
    assert.equal(current.maxWait, Math.floor((count - 1) / 4) * 25)
    assert.ok(current.p95 <= base.p95 && current.throughput >= base.throughput)
  }
})

test('affinity does not strand unrelated jobs and hard mounts remain local in order', () => {
  const { ids, items } = workload(90, 'vitest')

  items[ids[0]].operation.runner = 'build'
  items[ids[6]].operation.mounts = [ids[0]]
  items[ids[8]].resources = items[ids[6]].resources
  const groups = dispatch(ids, items)

  assert.ok(groups.length > 1 && groups.length <= 4)
  const joined = groups.find((g) => g.operations.includes(ids[6])).operations

  assert.deepEqual(
    joined.filter((id) => [ids[0], ids[6], ids[8]].includes(id)),
    [ids[0], ids[6], ids[8]]
  )
  for (const g of groups) {
    assert.deepEqual(
      g.operations,
      ids.filter((i) => g.operations.includes(i))
    )
  }
})

test('no reuse on a rerun, invalid comparison, stale tree or incomplete history', () => {
  const remote = { api: () => assert.fail('unexpected lookup') }

  for (const [attempt, complete] of [
    [2, true],
    [1, false]
  ]) {
    const pool = mainSource(
      remote,
      { ...identity(), attempt },
      { complete, records: [] }
    )

    assert.deepEqual(pool.rows(), [])
    assert.equal(pool.syntax('x'), undefined)
  }

  for (const value of ['{', '{}', null, '{"tree":"wrong","rows":[]}']) {
    assert.equal(comparisonFrom(value, tree({ x: 'x' }), {}), undefined)
  }
})

test('a missed optional installation initializes once per worker and leaves hits alone', () => {
  let enables = 0
  const store = prepareWorkerTools(
    { restore: (k) => (k === 'hit' ? {} : null) },
    false,
    () => enables++
  )

  assert.ok(store.restore('hit'))
  assert.equal(enables, 0)
  assert.equal(store.restore('miss'), null)
  assert.equal(store.restore('another'), null)
  assert.equal(enables, 1)
})

test('worker input prefetch excludes restored environments while preserving direct and cold inputs', () => {
  const groups = { operations: ['leaf'] }
  const operations = {
    leaf: { operation: { inputs: ['a'] }, tools: ['warm', 'cold'] }
  }
  const tools = new Map([
    ['warm', { inputs: ['large', 'a'] }],
    ['cold', { inputs: ['lock', 'a'] }]
  ])
  const selected = workerInputs(
    groups,
    operations,
    tools,
    (key) => key === 'warm'
  )

  assert.deepEqual([...selected.prefetch], ['a', 'lock'])
  assert.deepEqual([...selected.inputs], ['a', 'large', 'lock'])
  assert.deepEqual([...selected.demanded], ['warm', 'cold'])
})

test('base facts preserve operation proofs, reasons, membership and transitive edits exactly', () => {
  let encoded

  planCandidate(
    example(
      {},
      {
        collect: () => ({
          base: tree({ ...fixture, 'app.ts': 'old' }),
          current: tree(fixture)
        }),

        capture(snapshot, index) {
          encoded = comparisonFor(snapshot, index)
        }
      }
    )
  )
  assert.ok(encoded)
  const { ['data/sample.json']: removed, ...without } = fixture
  const versions = [
    { ...fixture, 'app.ts': 'modified' },
    { ...fixture, 'bridge.ts': 'changed' },
    { ...fixture, 'data/added.json': removed },
    { ...without, 'data/replaced.json': removed },
    {
      ...fixture,
      'app.ts': { ...tree(fixture).entries.get('app.ts'), mode: '100755' }
    }
  ]

  for (const files of versions) {
    const input = example(
      {},
      { collect: () => ({ base: tree(fixture), current: tree(files) }) }
    )
    const cold = planCandidate(input)
    let calls = 0
    const warm = planCandidate({
      ...input,

      previous: (s, c) => comparisonFrom(encoded, s, c),

      compile(s) {
        calls++

        return input.compile(s)
      }
    })

    assert.equal(calls, 1)
    assert.deepEqual(warm, cold)
  }

  const valid = JSON.parse(encoded)
  const current = {
    ids: new Set(valid.rows.map((row) => row[0])),

    inspect: () => ({ events: ['pr'] })
  }
  const base = tree(fixture)

  assert.equal(comparisonFrom(encoded, tree(versions[0]), current), undefined)
  assert.equal(comparisonFrom(encoded, base, { ids: new Set() }), undefined)
  assert.equal(
    comparisonFrom(encoded, base, {
      ...current,

      inspect: () => ({ events: ['weekly'] })
    }),
    undefined
  )
  for (const rows of [
    [...valid.rows, valid.rows[0]],
    [['broken', true, valid.rows[0][2], [-1]]],
    [['x', true, 'bad', []]]
  ]) {
    assert.equal(
      comparisonFrom(JSON.stringify({ ...valid, rows }), base, current),
      undefined
    )
  }
})

test('a partial parser hit batches only uncached controls in a single request', () => {
  const files = ['policy.json', 'unchanged.json', 'extra.json', 'script.ts']
  const s = tree(Object.fromEntries(files.map((file) => [file, file])))

  for (const [file, entry] of s.entries) {
    entry.oid = blobId(Buffer.from(file), 40)
  }

  const cold = syntaxIndex({ identity: identity() })
  const reader = cold.forTree(s)

  reader.read('unchanged.json')
  reader.syntax('script.ts', () => fileLinks('script.ts', 'export {}'))
  const priorIndex = {
    ...cold.save(),

    authenticate: () => true
  }
  const batches = []
  const warm = syntaxIndex({ identity: identity(), priorIndex }).forTree({
    ...s,

    prefetch: (items) => batches.push(items)
  })

  warm.prefetch(files.slice(0, 3))
  assert.deepEqual(batches, [['policy.json', 'extra.json']])
})

test('eligible prerequisite hits shrink the matrix without changing cold obligations or execution order', () => {
  const rows = Array.from({ length: 16 }, (_, i) =>
    operation('build-' + i, ['bridge.ts'], {
      runner: 'build',
      events: [],
      outputs: ['dest-' + i],
      tools: ['builder']
    })
  )
  const parent = rows.map((r) => r.id)

  rows.push(
    operation('consumer', ['app.ts'], { needs: parent }),
    operation('independent', ['app.ts'], {
      runner: 'node',
      args: ['--test', 'app.ts']
    })
  )
  const input = example(
    { 'app.ts': 'edited' },
    {
      compile: (s) =>
        operationGraph({ files: [...s.entries.keys()], declarations: rows })
    }
  )
  const cold = planCandidate(input)

  assert.equal(cold.prepare.length, 16)
  assert.equal(cold.groups.length, 2)
  let selections = 0
  const warm = planCandidate({
    ...input,

    placementInputs(plan) {
      selections++
      assert.throws(() => plan.execute.pop())

      return Object.fromEntries(
        plan.prepare.map((id) => [
          plan.operations[id].key,
          { kind: 'build', id }
        ])
      )
    }
  })

  assert.equal(selections, 1)
  assert.deepEqual(warm.groups, [{ id: 'g0', operations: cold.execute }])
  assert.deepEqual({ ...warm, groups: cold.groups }, cold)
  const partial = planCandidate({
    ...input,

    placementInputs: () => ({
      [cold.operations[parent[0]].key]: { kind: 'build', id: parent[0] }
    })
  })

  assert.deepEqual(partial, cold)
})
