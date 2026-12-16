import test from 'node:test'
import assert from 'node:assert/strict'
import { operationGraph } from '../../ci/operations/graph.mjs'

const contracts = [
  {
    id: 'build',
    owner: 'package',
    runner: 'tsc',
    args: ['-b'],
    inputs: ['package/src/*.ts'],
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
  'package/src/a.ts',
  'app/unit.mjs',
  'app/link.mjs',
  'app/empty.txt'
]

const compile = (patch) => {
  const declarations = structuredClone(contracts)

  patch?.(declarations)

  return operationGraph({ files, declarations })
}

test('shares prerequisites without turning them into independent checks', () => {
  const graph = compile()

  assert.deepEqual(graph.consumers('package/src/a.ts'), [
    'build',
    'integration',
    'unit'
  ])
  assert.deepEqual(graph.consumers('app/unit.mjs'), ['unit'])
  assert.deepEqual(graph.inputs('unit'), ['app/unit.mjs', 'package/src/a.ts'])
  assert.deepEqual(graph.order(['unit', 'integration']), [
    'build',
    'integration',
    'unit'
  ])
  assert.deepEqual(graph.consumers('app/empty.txt'), [])
  assert.deepEqual(graph.operation('unit').events, ['daily', 'pr'])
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
    () => operationGraph({ files, declarations, sources: unresolved }),
    /unknown input/
  )
})
