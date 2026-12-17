import test from 'node:test'
import assert from 'node:assert/strict'

test('unrelated reporter probe', () => {
  assert.ok(import.meta.url.endsWith('/sibling-probe.mjs'))
})
