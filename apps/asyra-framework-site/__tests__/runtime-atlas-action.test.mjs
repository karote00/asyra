import assert from 'node:assert/strict'
import test from 'node:test'
import { runCaseToCompletion } from '../lib/runtime-atlas/runtime.mjs'

test('AI runtime executes one registered action through app transaction policy', async () => {
  const result = await runCaseToCompletion('ai-registered-action')

  assert.equal(result.status, 'succeeded')
  assert.equal(result.result.visible, false)
  assert.equal(result.result.transactionCount, 1)
  assert.equal(result.result.providerKind, 'deterministic-app-provider')
})
