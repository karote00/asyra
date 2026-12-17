import test from 'node:test'
import assert from 'node:assert/strict'
import { fileLinks } from '../../ci/operations/syntax.mjs'

test('ordinary script syntax and functional deadlines are enforced while indexing, including unattached cases', () => {
  for (const [file, text] of [
    ['create-app/sample/bin/index.js', 'if ('],
    ['apps/sample/scripts/helpers.cases.mjs', 'test.setTimeout(10)'],
    ['packages/sample/case.test.ts', 'beforeEach(fn, {timeout: 500})'],
    ['scripts/__tests__/app-update-fixtures.test.mjs', 'export {}']
  ]) {
    assert.throws(
      () => fileLinks(file, text),
      /Invalid source syntax|Functional deadline|Missing fixture registration/,
      file
    )
  }
})

test('Vitest defaults require an effective zero in the test settings themselves', () => {
  const config = 'packages/sample/vitest.config.ts'

  for (const body of [
    'export default {test:{}} //testTimeout:0,hookTimeout:0',
    'export default {test:{hookTimeout:0,testTimeout:0,...late}}',
    'export default {test:{hookTimeout:0,testTimeout:5}}',
    'export default {test:{hookTimeout:0},testTimeout:0}',
    'export default {test:{hookTimeout:0,testTimeout:0},...other}'
  ]) {
    assert.throws(() => fileLinks(config, body), /Vitest defaults/, body)
  }

  assert.doesNotThrow(() =>
    fileLinks(
      config,
      'export default defineConfig({test:{testTimeout:0, hookTimeout:0}})'
    )
  )
})
