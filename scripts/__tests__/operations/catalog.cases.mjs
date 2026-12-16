import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { sim, design } from './expectations.mjs'

// Rehearse the source handoff with the old routing test entry points removed.
// Only this fixture constructs the proposed tree. Production must always
// index the actual tree and reject any remaining unresolved entry.
const replacing = new Set([
  'brand-neutral-code',
  'display-name-separators',
  'repository-text',
  'eslint-readability',
  'hosting-retirement',
  'validation-timing',
  'ci-independence',
  'validation-coverage',
  'validation-inventory',
  'cadence-inventory',
  'ci-cadence',
  'ci-scope',
  'main-integration',
  'test-impact',
  'pull-request-browser',
  'routing-acceptance',
  'workflow-definition',
  'workflow-cli',
  'workflow-workspaces',
  'workflow-producers',
  'workflow-results',
  'workflow-reruns',
  'local-validation',
  'local-validation-runner',
  'validation-parity'
])
const inventory = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8' }
)
  .split('\0')
  .filter(Boolean)
const files = inventory.filter(
  (file) =>
    !replacing.has(/^scripts\/__tests__\/(.+)\.test\.[cm]js$/.exec(file)?.[1])
)

test('one tree binds actual test, check, tool and build operations in both directions', (t) => {
  const seen = new Set()
  const graph = sourceOperations({
    files,

    read(file) {
      assert.ok(!seen.has(file), file)
      seen.add(file)
      assert.doesNotMatch(
        file,
        /(?:^|\/)e2e\/|\.browser\.spec\.|\.profile\.test\.|\.manual\.test\.|(?:^|\/)\.gitignore$/
      )

      return readFileSync(file, 'utf8')
    }
  })
  const ids = graph.ids()
  const tools = resourceIndex({
    files,

    read: (file) => readFileSync(file, 'utf8'),

    platform: 'linux-node24-x64'
  })

  t.diagnostic(
    ids.length + ' operations and ' + seen.size + ' distinct source reads'
  )
  const declared = new Set(files)
  const reverse = new Map()
  const workspaces = new Set()
  const signatures = new Set()

  for (const id of ids) {
    const row = graph.operation(id)

    assert.equal(row.id, id)
    const profiles = tools.resources(row)

    assert.equal(profiles.length, row.tools.length ? 1 : 0, id)
    for (const profile of profiles) {
      if (['build', 'tsc', 'vitest', 'supervised'].includes(row.runner)) {
        assert.equal(profile.kind, 'installation', id)
        assert.ok(profile.inputs.includes(row.owner + '/package.json'), id)
        workspaces.add(row.owner)
      } else {
        assert.equal(profile.kind, 'tools', id)
      }

      signatures.add(profile.key)
      for (const tool of row.tools) {
        assert.ok(profile.project.dependencies[tool], id + ' - ' + tool)
      }

      assert.ok(
        !Object.keys(profile.project.dependencies).some((name) =>
          /playwright|puppeteer/.test(name)
        ),
        id
      )
    }

    assert.ok(row.inputs.length > 0)
    for (const file of graph.inputs(id)) {
      assert.ok(declared.has(file), file)
      if (!reverse.has(file)) {
        reverse.set(file, new Set(graph.consumers(file)))
      }

      assert.ok(reverse.get(file).has(id), file + ' - ' + id)
    }
  }

  assert.ok(workspaces.size)
  t.diagnostic(
    workspaces.size +
      ' installation owners and ' +
      signatures.size +
      ' unique profiles'
  )
  for (const file of files.filter((file) =>
    /(?:^|\/)\.gitignore$/.test(file)
  )) {
    assert.deepEqual(graph.consumers(file), [], file)
  }

  assert.deepEqual(
    graph.consumers(sim),
    ['dependency:', 'eslint:', 'naming:', 'test:'].map((prefix) => prefix + sim)
  )
  assert.deepEqual(graph.operation('test:' + sim).tools, [])
  assert.deepEqual(graph.order(['test:' + sim]), ['test:' + sim])
  for (const file of [
    design,
    'sdk/simulation/src/index.ts',
    'packages/utils/src/index.ts'
  ]) {
    const affected = graph.consumers(file)

    for (const check of ['naming', 'eslint', 'dependency']) {
      assert.ok(affected.includes(check + ':' + file))
    }

    assert.ok(
      affected.some((id) => id.startsWith('build:')),
      file
    )
  }

  assert.ok(!graph.consumers(design).some((id) => id.includes('asyra-bim')))
  for (const file of [
    '.github/workflows/main.yml',
    'apps/asyra-sim/package.json'
  ]) {
    assert.ok(graph.consumers(file).includes('test:' + sim))
  }

  assert.deepEqual(
    graph
      .consumers('scripts/__tests__/fixtures/security-audit/picomatch.ndjson')
      .filter((id) => id.startsWith('test:')),
    ['test:scripts/__tests__/security-audit.test.mjs']
  )
  assert.deepEqual(
    graph.consumers('apps/asyra-bim/e2e/batch-output.spec.ts'),
    []
  )
  assert.ok(
    graph
      .consumers('create-app/starter-app/template/gitignore')
      .includes('test:scripts/__tests__/create-app-archive.test.mjs')
  )
})
