import assert from 'node:assert/strict'
import test from 'node:test'
import { runCaseToCompletion } from '../lib/runtime-atlas/runtime.mjs'

test('one canonical mutation fans out to four App-owned projections', async () => {
  const result = await runCaseToCompletion('canonical-projection-fanout')

  assert.equal(result.status, 'succeeded')
  assert.equal(result.result.canonical.status, 'approved')
  assert.deepEqual(Object.keys(result.result.projections).sort(), [
    'canvas',
    'hierarchy',
    'properties',
    'serialization'
  ])
})
