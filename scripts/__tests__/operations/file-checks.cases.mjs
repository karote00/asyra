import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { ESLint } from 'eslint'
import { fileChecks } from '../../ci/operations/file-checks.mjs'
import { validateNaming } from '../../ci/naming/local.mjs'
import { checkName } from '../../ci/operations/check-name.mjs'
import { checkFile } from '../../ci/operations/check-file.mjs'
import { snapshotBoundary } from '../../ci/operations/boundary.mjs'

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8' }
)
  .split('\0')
  .filter(Boolean)

const read = (file) => readFileSync(file, 'utf8')

const forbiddenSource = snapshotBoundary(files, read)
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
    if (!forbiddenSource(file) && !(await engine.isPathIgnored(file))) {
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

test('hosting and workflow policy is checked on the exact source without invoking a repository scan', () => {
  for (const [file, text] of [
    ['apps/asyra-design/src/index.tsx', "import 'vercel'"],
    ['packages/utils/src/index.ts', "export const provider = 'VERCEL'"],
    ['.github/workflows/main.yml', 'uses: vercel/provider'],
    ['scripts/workspace-index.mjs', 'npx skills update'],
    ['docs/public/start/install-skill.md', 'npx skills add'],
    ['docs/ai/workflows/agent-task.md', 'flow-inspector'],
    ['apps/asyra-bim/scripts/verify-app.mjs', '// flow_inspector']
  ]) {
    const op = find('naming', file)

    assert.ok(op, file)
    let reads = 0

    assert.throws(
      () =>
        checkName(op, (target) => {
          assert.equal(file, target)
          reads++

          return Buffer.from(text)
        }),
      /deployment|handoff/i,
      file
    )
    assert.equal(reads, 1)
  }

  for (const file of [
    'vercel.json',
    '.vercelignore',
    'apps/example/vercel.ts'
  ]) {
    const template = find('naming', 'package.json')

    assert.throws(
      () => checkName({ ...template, args: [file] }, () => Buffer.from('{}')),
      /deployment/i,
      file
    )
  }
})

test('a missing or excluded required public file fails before assigning naming work', () => {
  for (const options of [
    { files: files.filter((file) => file !== 'README.md') },
    { forbidden: (file) => file === 'README.md' }
  ]) {
    assert.throws(
      () =>
        fileChecks({
          files,
          read,
          providers: new Map(),
          subjects: new Map(),
          ...options
        }),
      /Missing required public surface - README.md/
    )
  }
})

test('naming rules reject invalid copy, local paths and identifiers on the subject file alone', () => {
  for (const [file, source] of [
    ['README.md', 'VR'],
    [sample, ['', 'Users', 'author', 'src'].join('/')],
    [sample, 'const ' + JSON.parse(read('package.json')).name + 'Internal = 1']
  ]) {
    const row = find('naming', file)

    assert.throws(
      () =>
        checkName(row, (subject) => {
          assert.equal(subject, file)

          return Buffer.from(source)
        }),
      assert.AssertionError
    )
  }
})

test('a malformed or excluded selection never falls back to a repository scan', () => {
  assert.equal(validateNaming([sample]), 1)
  for (const selection of [
    undefined,
    [],
    [sample, sample],
    ['.gitignore'],
    ['missing-file.md']
  ]) {
    assert.throws(
      () => validateNaming(selection),
      /naming (subjects|selection)/
    )
  }
})
