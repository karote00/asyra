import assert from 'node:assert/strict'
import test from 'node:test'
import { runCaseToCompletion } from '../lib/runtime-atlas/runtime.mjs'

test('retrieval stays read-only and mutation uses registered Feature API', async () => {
  const result = await runCaseToCompletion('machine-retrieval-action')

  assert.equal(result.status, 'succeeded')
  assert.equal(result.result.matches.length, 1)
  assert.equal(result.result.retrievalChangedCanonical, false)
  assert.equal(result.result.records['record-b'].status, 'approved')
  assert.equal(result.result.runtimeBoundary, 'browser/Core composition')
})
