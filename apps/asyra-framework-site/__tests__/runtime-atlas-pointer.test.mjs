import assert from 'node:assert/strict'
import test from 'node:test'
import { runCaseToCompletion } from '../lib/runtime-atlas/runtime.mjs'

test('continuous pointer settles three updates as one Undo unit', async () => {
  const result = await runCaseToCompletion('continuous-pointer-undo')

  assert.equal(result.status, 'succeeded')
  assert.equal(result.result.canonicalValue, 5)
  assert.equal(result.result.undoDepth, 1)
  assert.equal(result.result.undoValue, 0)
  assert.equal(result.result.redoValue, 5)
})
