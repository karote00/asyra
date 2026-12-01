import assert from 'node:assert/strict'
import test from 'node:test'
import { openBoards } from '@fixture/board-sdk'
import { archive, prioritize } from './actions.mjs'

test('archive requires a reason and changes only the requested ticket', () => {
  const [left, right] = openBoards()
  const untouched = right.read()

  assert.throws(() => archive(left, '  '), /archive reason/i)
  assert.deepEqual(left.read(), untouched)
  archive(left, 'Customer approved')
  assert.deepEqual(left.read(), {
    archived: true,
    reason: 'Customer approved',
    priority: 'low'
  })
  assert.deepEqual(right.read(), untouched)
})

test('priority changes only on the requested ticket', () => {
  const [left, right] = openBoards()
  const untouched = right.read()

  prioritize(left)
  assert.equal(left.read().priority, 'high')
  assert.deepEqual(right.read(), untouched)
})
