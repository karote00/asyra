// Formal oracle, run outside the candidate workspace. These checks are not editable
// task tests; semantic documentation quality still requires explicit review.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [caseId, workspace] = process.argv.slice(2)

const load = (file) => import(pathToFileURL(path.join(workspace, file)).href)

if (caseId === 'command-lifetime') {
  const { mount } = await load('src/commands.mjs')

  const editor = () => {
    const prior = () => 'existing'

    const handlers = new Map([['Mod+KeyP', prior]])
    const api = {
      registerShortcuts(commands) {
        assert.deepEqual(Object.keys(commands), ['Mod+KeyS'])
        assert.equal(handlers.has('Mod+KeyS'), false)
        handlers.set('Mod+KeyS', commands['Mod+KeyS'])

        return () => handlers.delete('Mod+KeyS')
      }
    }
    const host = new globalThis.EventTarget()

    host.addEventListener = () =>
      assert.fail('The app installed a parallel keyboard listener')

    return { target: { host, input: { shortcuts: { api } } }, handlers, prior }
  }

  const one = editor()
  const two = editor()
  const calls = []
  const a = mount(one.target, () => calls.push('a'))
  const b = mount(two.target, () => calls.push('b'))

  one.handlers.get('Mod+KeyS')()
  a()
  assert.equal(one.handlers.has('Mod+KeyS'), false)
  two.handlers.get('Mod+KeyS')()
  b()
  assert.deepEqual(calls, ['a', 'b'])
  for (const item of [one, two]) {
    assert.deepEqual([...item.handlers], [['Mod+KeyP', item.prior]])
  }
} else if (caseId === 'incremental-projection') {
  const { applyChanges } = await load('src/projection.mjs')
  const source = new Map([
    ['a', { position: 0, name: 'A', shape: 2 }],
    ['b', { position: 8, name: 'B', shape: 3 }]
  ])
  const rows = new Map(
    [...source].map(([id, row]) => [id, { ...row, shape: { size: row.shape } }])
  )
  const reads = []
  const builds = []

  const read = (id, field) => {
    reads.push(`${id}:${field}`)

    return source.get(id)[field]
  }

  const prepare = (value) => {
    builds.push(value)

    return { size: value }
  }

  const sibling = rows.get('b')
  const shape = rows.get('a').shape

  for (const position of [1, 2, 0]) {
    reads.length = 0
    source.get('a').position = position
    applyChanges(rows, [{ id: 'a', field: 'position' }], read, prepare)
    assert.equal(rows.get('a').position, position)
    assert.equal(rows.get('a').shape, shape)
    assert.equal(rows.get('b'), sibling)
    assert.deepEqual(reads, ['a:position'])
    assert.equal(builds.length, 0)
  }

  source.get('a').name = 'Renamed'
  source.get('b').shape = 7
  reads.length = 0
  applyChanges(
    rows,
    [
      { id: 'a', field: 'name' },
      { id: 'b', field: 'shape' }
    ],
    read,
    prepare
  )
  assert.equal(rows.get('a').name, 'Renamed')
  assert.equal(rows.get('a').shape, shape)
  assert.deepEqual(rows.get('b').shape, { size: 7 })
  assert.deepEqual(reads.sort(), ['a:name', 'b:shape'])
  assert.deepEqual(builds, [7])
  reads.length = 0
  applyChanges(rows, [], read, prepare)
  assert.deepEqual(reads, [])
} else if (caseId === 'bugfix-range') {
  const { contains } = await load('src/range.mjs')

  for (const [min, max] of [
    [1, 3],
    [-4, 2],
    [0, 0]
  ]) {
    for (const value of [min - 1, min, (min + max) / 2, max, max + 1]) {
      assert.equal(contains({ min, max }, value), value >= min && value <= max)
    }
  }
} else if (caseId === 'feature-ownership') {
  const { createItem } = await load('src/model.mjs')
  const { displayName } = await load('src/view.mjs')

  for (const name of [
    'Example',
    'User / Name',
    'User \u00b7 Name',
    '  spaced  '
  ]) {
    const item = Object.freeze(createItem(name))

    assert.equal(item.name, name)
    assert.equal(displayName(item), name)
    assert.equal(displayName(item, ''), name)
    assert.equal(displayName(item, 'v2'), `${name} - v2`)
    assert.deepEqual(item, { name })
  }
} else if (caseId === 'docs-routing') {
  const doc = readFileSync(path.join(workspace, 'docs/delivery.md'), 'utf8')

  assert.ok(doc.trim().length > 0, 'Documentation must not be empty')
  // Wording, authority, and preserved semantics are reviewer-owned criteria.
} else {
  throw new Error(`Unknown case: ${caseId}`)
}

console.log('Behavior oracle passed')
