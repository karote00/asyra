/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const { timingOnly } = require('../timing-impact.cjs')

test('case budget edits cannot hide changed logic, skipped work or process guards', () => {
  const file = 'apps/shop/test.spec.ts'
  const source =
    "test('buy', async () => {test.setTimeout(5000)\nexpect(price).toBe(3)})"
  const candidate = source.replace('5000', '0')

  assert.ok(timingOnly(file, source, candidate))
  for (const edited of [
    candidate.replace('toBe(3)', 'toBe(4)'),
    candidate.replace('test(', 'test.skip('),
    candidate.replace('0)', '300)')
  ]) {
    assert.equal(timingOnly(file, source, edited), false)
  }

  assert.equal(
    timingOnly(file, source.replace('5000', 'charge()'), candidate),
    false
  )
  assert.equal(
    timingOnly(file, 'spawn(cmd,{timeout:10})', 'spawn(cmd,{timeout:0})'),
    false
  )
  assert.equal(
    timingOnly(file, "test('a',{timeout:5},fn)", "test('a',{ timeout: 0 },fn)"),
    true
  )
  assert.equal(
    timingOnly(file, "test('a',{timeout:5},fn)", "test('a',other)"),
    false
  )
  assert.equal(
    timingOnly(
      'playwright.config.ts',
      'defineConfig({webServer:{timeout:90}})',
      'defineConfig({webServer:{timeout:0}})'
    ),
    false
  )
})
