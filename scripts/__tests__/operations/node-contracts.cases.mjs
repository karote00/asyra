import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import {
  isolatedTree,
  snapshotReader
} from '../../ci/execution/materialize.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { testFolder, workingSource } from './worker-fixture.mjs'
import { sim } from './expectations.mjs'

test('every child-free Node contract has the required real cases and works using only its declared checkout', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)
  const completed = new Set()
  let count = 0

  for (const id of graph.ids()) {
    if (!id.startsWith('test:')) {
      continue
    }

    const op = graph.operation(id)

    if (
      op.runner !== 'node' ||
      op.calls.length ||
      op.tools.length ||
      op.needs.length
    ) {
      continue
    }

    assert.ok(!completed.has(id))
    const result = isolatedNode(op, inventory.select(op), parent)
    const observed = verifyNode(op, result)

    assert.equal(observed.launches.length, 1)
    count += observed.cases.length
    completed.add(id)
  }

  assert.ok(completed.has('test:' + sim))
  assert.deepEqual(readdirSync(parent), [])
  t.diagnostic(completed.size + ' processes and ' + count + ' completed cases')
})
test('source material is checked by content once, cannot escape the input tree and is removed on failure', (t) => {
  const parent = testFolder(t)
  let reads = 0
  const file = 'package.json'
  const bytes = Buffer.from('{}')
  const entry = { oid: blobId(bytes), mode: '100644', size: 2 }
  const source = snapshotReader({ [file]: entry, 'second.json': entry }, () => {
    reads++

    return bytes
  })
  const op = { inputs: [file, 'second.json'] }

  assert.throws(
    () =>
      isolatedTree({ op, parent, source }, () => {
        throw new Error('case failed')
      }),
    /case failed/
  )
  assert.equal(reads, 1)
  assert.equal(source.fetched.length, 1)
  assert.deepEqual(readdirSync(parent), [])
  assert.throws(
    () =>
      snapshotReader({ [file]: entry }, () => Buffer.from('[]')).bytes(file),
    /Wrong content/
  )
  for (const input of [
    '../sibling',
    'absolute/../parent',
    '/etc',
    'repo/e2e/internal.spec.ts',
    '.gitignore'
  ]) {
    assert.throws(() => source.bytes(input), /Invalid material/)
  }

  for (const fixtureLinks of [['../unsafe'], ['/external'], ['e2e/hidden']]) {
    assert.throws(
      () =>
        isolatedTree(
          { op: { ...op, fixtureLinks, scratch: ['tmp'] }, source, parent },
          () => true
        ),
      /Invalid material/
    )
  }

  assert.deepEqual(readdirSync(parent), [])
})
