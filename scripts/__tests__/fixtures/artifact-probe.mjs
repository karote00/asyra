import test from 'node:test'
import assert from 'node:assert/strict'

test('Design production reporter probe', () => {
  assert.ok(import.meta.url.endsWith('/artifact-probe.mjs'))
})
