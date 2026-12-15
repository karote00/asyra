import test from 'node:test'
import assert from 'node:assert/strict'
import {
  authoredInputs,
  trackedFiles,
  repositoryTextViolations
} from '../ci/authored-files.mjs'

test('repository text rules cover shared scripts, package sources, public documentation and READMEs', () => {
  const files = [
    'scripts/sample.cjs',
    'packages/sample/src/reader.ts',
    'apps/sample/README.md',
    'docs/public/guide.md',
    'README',
    'apps/sample/src/app.ts',
    'scripts/fixture.json'
  ]
  const seen = []
  const result = repositoryTextViolations(files, (file) => {
    seen.push(file)

    return String.fromCodePoint(0x2014) + '__' + 'SyntheticHandle__'
  })

  assert.deepEqual(seen, files.slice(0, 5))
  assert.deepEqual(result, seen)
})

test('repository text rules check only admitted ordinary inputs', () => {
  const inputs = authoredInputs() ?? trackedFiles()

  assert.deepEqual(repositoryTextViolations(inputs), [])
})
