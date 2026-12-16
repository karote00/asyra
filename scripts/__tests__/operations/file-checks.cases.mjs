import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { ESLint } from 'eslint'
import { fileChecks } from '../../ci/operations/file-checks.mjs'
import { checkName } from '../../ci/operations/check-name.mjs'
import { checkFile } from '../../ci/operations/check-file.mjs'
import { dedicatedSource } from '../../ci/operations/boundary.mjs'
import { browserSource, forbiddenSource } from '../../ci/source-test-policy.cjs'

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8' }
)
  .split('\0')
  .filter(Boolean)

const read = (file) => readFileSync(file, 'utf8')

const declarations = fileChecks({ files, read })

const find = (runner, file, all = declarations) =>
  all.find((row) => row.runner === runner && row.args[0] === file)

const sample = 'apps/asyra-sim/scripts/__tests__/supervise-tests-ci.test.mjs'

test('Sim source checking is file-local and has no implicit repository discovery', () => {
  for (const runner of ['eslint', 'naming', 'dependency']) {
    const row = find(runner, sample)

    assert.deepEqual(row.args, [sample])
    assert.deepEqual(
      row.inputs.filter((f) => /\.test\./.test(f)),
      [sample]
    )
    assert.ok(!row.inputs.includes('package.json'))
  }
})
test('literal ignores, browser inputs, nested manifests and ordinary code have distinct owners', () => {
  for (const row of declarations) {
    assert.ok(
      !row.inputs.some(
        (file) => forbiddenSource(file) || /(^|\/)\.gitignore$/.test(file)
      ),
      row.id
    )
  }

  assert.equal(
    find('dependency', 'create-app/asyra-design/template/src/main.tsx'),
    undefined
  )
  assert.ok(find('dependency', 'sdk/simulation/src/index.ts'))
  assert.ok(find('naming', '.github/dependabot.yml'))
})
test('all ordinary lint subjects agree with independent ESLint config resolution', async () => {
  const engine = new ESLint({ overrideConfigFile: 'eslint.config.js' })
  const actual = declarations
    .filter((row) => row.runner === 'eslint')
    .map((row) => row.args[0])
    .sort()
  const expected = []

  for (const file of files) {
    if (
      !browserSource(file) &&
      !forbiddenSource(file) &&
      !dedicatedSource(file) &&
      !(await engine.isPathIgnored(file))
    ) {
      expected.push(file)
    }
  }

  assert.deepEqual(
    actual.filter((f) => !expected.includes(f)),
    []
  )
  assert.deepEqual(
    expected.filter((f) => !actual.includes(f)),
    []
  )
})
test('workspace script changes preserve dependency and naming work, lost imports invalidate only readers', () => {
  const manifest = 'apps/asyra-sim/package.json'
  const source = 'apps/asyra-sim/src/example.ts'
  const utility = '@asyra/utils'

  const all = (deps) =>
    fileChecks({
      files: [...files, source],

      read: (file) => {
        if (file === source) {
          return "import '" + utility + "'"
        }

        return file === manifest
          ? JSON.stringify({
              ...JSON.parse(read(file)),
              scripts: { check: 'new' },
              dependencies: deps,
              peerDependencies: {}
            })
          : read(file)
      }
    })

  const declared = all({ [utility]: 'workspace:*' })
  const missing = all({})

  assert.deepEqual(
    find('dependency', sample, declared),
    find('dependency', sample, missing)
  )
  assert.deepEqual(find('naming', sample), find('naming', sample, missing))

  const access = () => Buffer.from("import '" + utility + "'")

  assert.doesNotThrow(() =>
    checkFile(find('dependency', source, declared), access)
  )
  assert.throws(
    () => checkFile(find('dependency', source, missing), access),
    /utils/
  )
  assert.throws(
    () =>
      checkName(find('naming', sample), () =>
        Buffer.from('const ' + ['As', 'yra'].join('') + 'CustomName = 1')
      ),
    /CustomName/
  )
})
