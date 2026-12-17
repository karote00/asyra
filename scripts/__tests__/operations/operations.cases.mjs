import test from 'node:test'
import assert from 'node:assert/strict'
import { operationGraph } from '../../ci/operations/graph.mjs'

const manifest = 'package/package.json'
const runtimeTools = new Map([[manifest, ['runtime']]])
const contracts = [
  {
    id: 'build',
    owner: 'package',
    runner: 'tsc',
    args: ['-b'],
    inputs: [manifest, 'package/src/*.ts'],
    outputs: ['package/dist/index.js'],
    needs: [],
    events: []
  },
  {
    id: 'unit',
    owner: 'app',
    runner: 'node',
    args: ['--test', 'app/unit.mjs'],
    inputs: ['app/unit.mjs'],
    needs: ['build'],
    events: ['pr', 'daily']
  },
  {
    id: 'integration',
    owner: 'app',
    runner: 'node',
    args: ['--test', 'app/link.mjs'],
    inputs: ['app/link.mjs'],
    needs: ['build'],
    events: ['weekly']
  }
]
const files = [
  manifest,
  'package/src/a.ts',
  'app/unit.mjs',
  'app/link.mjs',
  'app/empty.txt'
]

const compile = (patch) => {
  const declarations = structuredClone(contracts)

  patch?.(declarations)

  return operationGraph({ runtimeTools, files, declarations })
}

test('shares prerequisites without turning them into independent checks', () => {
  const graph = compile()

  assert.deepEqual(graph.consumers('package/src/a.ts'), [
    'build',
    'integration',
    'unit'
  ])
  assert.deepEqual(graph.consumers('app/unit.mjs'), ['unit'])
  assert.deepEqual(graph.inputs('unit'), [
    'app/unit.mjs',
    manifest,
    'package/src/a.ts'
  ])
  assert.deepEqual(graph.order(['unit', 'integration']), [
    'build',
    'integration',
    'unit'
  ])
  assert.deepEqual(graph.consumers('app/empty.txt'), [])
  assert.deepEqual(graph.operation('unit').events, ['daily', 'pr'])
})

test('consumers cannot mount a producer without its manifest and explicit runtime imports', () => {
  assert.deepEqual(compile().operation('unit').tools, ['runtime'])
  assert.deepEqual(compile().operation('unit').mounts, ['build'])
  assert.throws(
    () => operationGraph({ files, declarations: contracts }),
    /Missing runtime manifest/
  )
  assert.throws(
    () =>
      compile((rows) => {
        rows[0].inputs = ['package/src/*.ts']
      }),
    /Missing producer manifest/
  )
})

test('rejects cycles, ambiguous resources, missing prerequisites and empty selections', () => {
  for (const mutate of [
    (rows) => rows[0].needs.push('unit'),
    (rows) => rows[0].needs.push('unknown'),
    (rows) => (rows[0].inputs = ['missing/*.ts']),
    (rows) => (rows[0].inputs = ['../foreign']),
    (rows) => (rows[0].outputs = ['dir\\file']),
    (rows) => (rows[1].args = ['--test', 'app/e2e/test.mjs']),
    (rows) => (rows[1].outputs = [...rows[0].outputs]),
    (rows) => rows[1].needs.push('build'),
    (rows) => (rows[1].args = []),
    (rows) => (rows[1].inputs = []),
    (rows) => (rows[1].events = ['unsupported']),
    (rows) => (rows[2].id = 'unit')
  ]) {
    assert.throws(() => compile(mutate))
  }
})

test('ordinary operations cannot depend on a forbidden runner through a prerequisite', () => {
  for (const runner of [
    'browser',
    'production',
    'profile',
    'hardware',
    'release'
  ]) {
    assert.throws(
      () => compile((rows) => (rows[0].runner = runner)),
      /unit|build/
    )
  }
})

test('resolves membership separately for each immutable tree', () => {
  const old = compile()
  const after = operationGraph({
    files: [...files, 'package/src/b.ts'],
    runtimeTools,
    declarations: contracts
  })

  assert.deepEqual(old.consumers('package/src/b.ts'), [])
  assert.deepEqual(after.consumers('package/src/b.ts'), [
    'build',
    'integration',
    'unit'
  ])
  assert.throws(() => after.operation('missing'))
  const copy = after.operation('unit')

  copy.needs.length = 0
  assert.deepEqual(after.order(['unit']), ['build', 'unit'])
})

test('an unresolved source cannot be silently dropped by an operation', () => {
  const unresolved = {
    requireResolved() {
      throw new Error('unknown input')
    }
  }
  const declarations = [{ ...contracts[1], needs: [], roots: ['app/unit.mjs'] }]

  assert.throws(
    () =>
      operationGraph({
        runtimeTools,
        files,
        declarations,
        sources: unresolved
      }),
    /unknown input/
  )
})

test('propagates absence through producers without inserting a checkout path', () => {
  const graph = compile((rows) => {
    rows[0].absent = ['package/removed.ts']
  })

  assert.deepEqual(graph.consumers('package/removed.ts'), [
    'build',
    'integration',
    'unit'
  ])
  assert.deepEqual(graph.inputs('unit'), [
    'app/unit.mjs',
    manifest,
    'package/src/a.ts'
  ])
  assert.deepEqual(graph.operation('build').absent, ['package/removed.ts'])
  assert.throws(() =>
    compile((rows) => {
      rows[0].absent = ['package/src/a.ts']
    })
  )
})

test('build input edges name both a producer and the output it supplies', () => {
  function graphFor(producer, path) {
    const declarations = structuredClone(contracts)

    declarations[1].needs = []
    declarations[1].roots = ['app/unit.mjs']
    const sources = {
      requireResolved: () => true,

      absent: () => [],

      dependencies: () => ['app/unit.mjs'],

      tools: () => [],

      artifacts: () => [{ producer, path }]
    }

    return operationGraph({ runtimeTools, files, declarations, sources })
  }

  const graph = graphFor('build', 'package/dist/index.js')

  assert.deepEqual(graph.order(['unit']), ['build', 'unit'])
  assert.deepEqual(graph.operation('unit').needs, ['build'])
  assert.throws(() => graphFor('build', 'package/dist/wrong.js'))
  assert.throws(() => graphFor('unit', 'package/dist/index.js'))
  assert.throws(() => graphFor('missing', 'package/dist/index.js'))
})

test('source runtime reads and child call sites survive compilation without granting launches', () => {
  const operation = { ...contracts[1], needs: [], roots: ['app/unit.mjs'] }
  const runtime = {
    kind: 'read',
    file: 'app/unit.mjs',
    expression: 'name',
    area: 'scratch'
  }
  const launch = {
    method: 'spawn',
    file: 'app/unit.mjs',
    expression: 'spawn(command)',
    argv: []
  }
  const sources = {
    requireResolved: (file) => assert.equal(file, 'app/unit.mjs'),

    dependencies: () => ['app/unit.mjs'],

    artifacts: () => [],

    absent: () => [],

    tools: () => [],

    runtime: () => [runtime],

    commands: () => [launch]
  }
  const row = operationGraph({
    files,
    declarations: [operation],
    sources
  }).operation('unit')

  assert.deepEqual(row.runtime, [runtime])
  assert.deepEqual(row.calls, [launch])
  assert.deepEqual(row.children, [])
  row.runtime[0].area = 'project'
  assert.equal(runtime.area, 'scratch')
})

test('source checks cannot silently launch another runner or consume a test result as setup', () => {
  for (const args of [
    ['--test', 'app/unit.mjs', 'app/link.mjs'],
    ['--test', 'app/*.mjs'],
    ['--test', '--test-name-pattern', 'case', 'app/unit.mjs'],
    ['--test', '--import', 'app/shim.mjs', 'app/unit.mjs'],
    ['--test', 'app/../app/unit.mjs'],
    ['--test', 'app/link.mjs'],
    ['--test']
  ]) {
    assert.throws(() =>
      compile((rows) => {
        rows[1].args = args
      })
    )
  }

  assert.throws(() =>
    compile((rows) => {
      rows[2].needs = ['unit']
    })
  )
  assert.throws(() =>
    compile((rows) => {
      rows[1].events.push('pr')
    })
  )
})
