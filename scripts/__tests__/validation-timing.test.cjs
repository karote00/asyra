/* eslint-disable @typescript-eslint/no-require-imports -- Node test entry. */
const assert = require('node:assert/strict')
const test = require('node:test')
const ts = require('typescript')
const { checkSyntax } = require('../ci/operations/timing.mjs')

function inspect(source, file = 'unit.test.ts') {
  checkSyntax(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true))
}

test('case and hook deadlines cannot hide behind a local option', () => {
  for (const command of [
    'test.setTimeout(10)',
    'it("sample", fn, 2000)',
    'test.afterEach({ timeout: limit }, fn)'
  ]) {
    assert.throws(() => inspect(command), /Functional deadline/)
  }

  inspect(
    'test.setTimeout(0); it("sample", {timeout:Infinity}, fn); supervise({timeout: 10})'
  )
})

test('Vitest defaults belong to the effective configuration and cannot be overwritten', () => {
  const file = 'app/vitest.config.ts'

  inspect('export default {test:{testTimeout:0, hookTimeout:0}}', file)
  assert.throws(
    () =>
      inspect(
        'export default {test:{testTimeout:0, hookTimeout:0},...patch}',
        file
      ),
    /Vitest defaults/
  )
})
