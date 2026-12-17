import assert from 'node:assert/strict'
import test from 'node:test'
import { runCaseToCompletion } from '../lib/runtime-atlas/runtime.mjs'

test('invalid input rolls back the complete preview without history', async () => {
  const result = await runCaseToCompletion('invalid-input-rollback')

  assert.equal(result.status, 'rejected')
  assert.equal(result.result.canonicalValue, 5)
  assert.equal(result.result.undoDepth, 0)
  assert.match(result.result.failure, /greater than or equal to zero/i)
})
