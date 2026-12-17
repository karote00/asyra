import test from 'node:test'
import assert from 'node:assert/strict'
import {
  initialComparison,
  inventoryKey
} from '../../ci/planning/transition.mjs'
import { tree, identity, ref } from './plan-examples.mjs'
import { revision } from '../../ci/planning/impact.mjs'

const base = tree({
  'removed.mjs': 'retired',
  'app.ts': 'code',
  'other.ts': 'other',
  'tool.ts': 'tool',
  'package.json': '{}'
})
const source = identity()
const record = {
  base: source.base,
  inventory: inventoryKey(base),
  removed: inventoryKey(base, ['removed.mjs']),
  successors: ['system.mjs']
}
const contents = {
  'app.ts': 'updated',
  'other.ts': 'other',
  'tool.ts': 'tool',
  'package.json': '{}',
  'system.mjs': 'source',
  'scripts/ci/operations/catalog.mjs': 'new',
  'scripts/ci/transition.json': JSON.stringify(record)
}

const state = (data, old = base) =>
  revision({ collect: () => ({ base: old, current: tree(data) }) })

test('an initial inventory can compare only its verified base with all reviewed retirements and replacements present', () => {
  const actual = state(contents)

  assert.equal(
    initialComparison(source, { ...actual, base: actual.current }),
    null
  )
  assert.throws(() =>
    initialComparison({ ...source, base: ref('later') }, actual)
  )
  assert.throws(() =>
    initialComparison(
      source,
      state(contents, tree({ 'removed.mjs': 'retired' }))
    )
  )
  for (const file of ['system.mjs', 'app.ts', 'scripts/ci/transition.json']) {
    const data = { ...contents }

    Reflect.deleteProperty(data, file)
    assert.throws(() => initialComparison(source, state(data)))
  }

  assert.throws(() =>
    initialComparison(source, state({ ...contents, 'removed.mjs': 'revived' }))
  )
})

test('first adoption reads current edges and exact changes without granting historical results or forcing unrelated checks', () => {
  const selection = initialComparison(source, state(contents))

  assert.equal(selection.removed('removed.mjs'), true)
  assert.equal(selection.removed('app.ts'), false)

  const operation = (id) => ({
    inputs: [id],
    presence: [],
    absent: [],
    directories: []
  })

  for (const [id, expected] of [
    ['app.ts', true],
    ['system.mjs', true],
    ['other.ts', false]
  ]) {
    assert.equal(selection.affects(operation(id)), expected)
  }
})

test('adoption distinguishes name changes, presence checks and edits to listed contents', () => {
  const op = { inputs: [], presence: [], absent: [], directories: [] }
  const selection = initialComparison(source, state(contents))

  assert.equal(
    selection.affects({
      ...op,
      directories: [{ path: '.', members: Object.keys(contents) }]
    }),
    true
  )
  assert.equal(selection.affects({ ...op, presence: ['app.ts'] }), false)
  assert.equal(selection.affects({ ...op, absent: ['removed.mjs'] }), true)
  const next = initialComparison(
    source,
    state({ ...contents, 'tree/sub/child.ts': 'one' })
  )

  assert.equal(next.affects({ ...op, presence: ['tree'] }), true)
  assert.equal(
    next.affects({ ...op, directories: [{ path: 'tree', members: ['sub/'] }] }),
    true
  )
})
