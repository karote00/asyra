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

test('only additive test registration can be classified as shared validation work', () => {
  const { additionalChecks } = require('../timing-impact.cjs')

  const manifest = (command) =>
    JSON.stringify({ scripts: { 'test:scripts': command } })

  const a = 'node --test scripts/__tests__/a.test.mjs'
  const b = ' scripts/__tests__/b.test.mjs'

  assert.ok(additionalChecks('package.json', manifest(a), manifest(a + b)))
  for (const changed of [
    'scripts/__tests__/b.test.mjs ' + a,
    a + ' && echo yes',
    a.replace('a.test', 'b.test'),
    a + ' --test-only'
  ]) {
    assert.equal(
      additionalChecks('package.json', manifest(a), manifest(changed)),
      false
    )
  }
})

test('the public source map can reflect only the exact hashes of additive test registration', () => {
  const { additionalChecks } = require('../timing-impact.cjs')
  const { createHash } = require('node:crypto')
  const name = 'docs/public/generated/source-map.json'
  const command = 'node --test scripts/__tests__/one.test.mjs'

  const manifest = (cmd) => JSON.stringify({ scripts: { 'test:scripts': cmd } })

  const old = manifest(command)
  const next = manifest(command + ' scripts/__tests__/two.test.mjs')
  const changed = manifest(command + ' && yarn build')

  const map = (text, extra = 'original', file = 'package.json') =>
    JSON.stringify({
      pages: [
        {
          id: extra,
          sources: [
            {
              path: file,
              sha256: createHash('sha256').update(text).digest('hex')
            }
          ]
        }
      ]
    })

  assert.ok(additionalChecks(name, map(old), map(next), old, next))
  assert.equal(additionalChecks(name, map(old), map(next), '', next), false)
  assert.equal(
    additionalChecks(name, map(old), map(changed), old, changed),
    false
  )
  assert.equal(
    additionalChecks(name, map(old), map(next, 'modified'), old, next),
    false
  )
  assert.equal(additionalChecks(name, map(old), map('wrong'), old, next), false)
  assert.equal(
    additionalChecks(
      name,
      map(old, 'page', 'other'),
      map(next, 'page', 'other'),
      old,
      next
    ),
    false
  )
})
