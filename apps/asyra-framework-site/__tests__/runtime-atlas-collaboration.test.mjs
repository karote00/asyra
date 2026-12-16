import assert from 'node:assert/strict'
import test from 'node:test'
import { runCaseToCompletion } from '../lib/runtime-atlas/runtime.mjs'

test('two in-browser actors converge through MemoryProvider transport', async () => {
  const result = await runCaseToCompletion('collaboration-two-actors')

  assert.equal(result.status, 'succeeded')
  assert.equal(result.result.actorA, 7)
  assert.equal(result.result.actorB, 7)
  assert.equal(result.result.durable, false)
  assert.equal(result.result.awarenessCanonical, false)
})
