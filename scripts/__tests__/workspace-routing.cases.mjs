import assert from 'node:assert/strict'
import test from 'node:test'
import {
  classifyChanges,
  readWorkspaceManifests,
  workflowScheduling
} from '../ci-scope.mjs'
import { browserTests } from '../ci/pull-request-policy.cjs'
import { dependencySpecs } from '../workspace-catalog.mjs'
import { repositoryTests } from '../run-repository-tests.mjs'

const manifests = readWorkspaceManifests(process.cwd())
const design = 'apps/asyra-design'
const knowledge = design + '/test-data/knowledge-evaluation/'

const checks = (...files) => {
  const result = classifyChanges(files, manifests)

  assert.deepEqual(result.unknownPaths, [])

  return result.executionPlan.checks
}

test('browser files cannot widen source selection alongside a focused edit', () => {
  const source = design + '/scripts/production-bundle.mjs'

  const select = (files) =>
    classifyChanges(files, manifests).workspaceMatrix.find(
      (w) => w.directory === design
    ).testSelection

  const ordinary = select([source])

  assert.deepEqual(ordinary.inputs, ['test:bundles'])
  for (const extra of [
    'e2e/app.spec.ts',
    'playwright.config.ts',
    'e2e/vite-document-database.config.ts'
  ]) {
    assert.deepEqual(select([source, design + '/' + extra]), ordinary, extra)
    assert.equal(select([design + '/' + extra]).mode, 'not-selected')
  }
})

test('only unchanged test moves into a registered browser contract in the same app retire the old unit path', async () => {
  const { browserContractMoves } = await import('../ci-scope.mjs')
  const target =
    'apps/asyra-office/scripts/__tests__/browser-configuration.test.ts'
  const old = target.replace('/scripts/', '/src/')

  const changes = (code, from, to) =>
    browserContractMoves([code, from, to, ''].join('\0'))

  assert.deepEqual([...changes('R100', old, target)], [old])
  for (const [code, from, to] of [
    ['R099', old, target],
    ['C100', old, target],
    ['R100', old.replace('office', 'bim'), target],
    ['R100', old.replace('configuration', 'other'), target],
    ['R100', old, target.replace('/scripts/', '/fixtures/')]
  ]) {
    assert.equal(changes(code, from, to).size, 0)
  }
})

test('ignore metadata never starts product jobs or a repository lint', () => {
  for (const file of [
    '.gitignore',
    'apps/asyra-design/.gitignore',
    'apps/asyra-office/.gitignore',
    'apps/asyra-fieldscope/.env.example'
  ]) {
    const plan = checks(file)

    assert.deepEqual(plan.workspaces, [], file)
    assert.equal(plan.lint.mode, 'not-selected', file)
    assert.deepEqual(plan.productionArtifacts.postMergeApps, [], file)
  }

  const mixed = checks('.gitignore', 'scripts/ci-scope.mjs')

  assert.equal(mixed.lint.mode, 'files')
  assert.deepEqual(mixed.lint.inputs, ['scripts/ci-scope.mjs'])
  assert.equal(checks('eslint.config.js').lint.mode, 'full')
  assert.equal(checks('.yarnrc.yml').securityAudit.mode, 'full')
  assert.equal(
    checks('.github/workflows/main.yml').repositoryScripts.mode,
    'files'
  )
})

test('consultation helpers and the edited contract select one source test with no app build', () => {
  const contract = knowledge + '__tests__/consultation.test.mjs'

  for (const files of [
    ['consultation-phases.mjs'],
    ['run-consultation.mjs'],
    ['consultation-phases.mjs', '__tests__/consultation.test.mjs']
  ]) {
    const plan = checks(...files.map((f) => knowledge + f))

    assert.deepEqual(
      plan.workspaces.map((w) => w.directory),
      []
    )
    assert.deepEqual(
      plan.repositoryScripts.tests.filter((f) => f === contract),
      [contract]
    )
    assert.equal(plan.frameworkDeclarations.mode, 'not-selected')
  }

  assert.ok(repositoryTests('daily').includes(contract))
})

test('registered source suites isolate data, source graph, site and type contracts', () => {
  const data = checks(knowledge + 'assessment.mjs').workspaces[0].tests

  assert.deepEqual(data.inputs, ['test:knowledge'])
  const source = checks(design + '/src/features/pen-tool/feature.ts')
    .workspaces[0].tests

  assert.equal(source.mode, 'files')
  assert.ok(source.inputs.includes('typecheck:pen-handoff'))
  assert.ok(!source.inputs.includes('test:knowledge'))
  assert.ok(source.runner.files.length > 0 && source.runner.files.length < 82)
  const site = checks('apps/asyra-framework-site/__tests__/docs.test.mjs')

  assert.deepEqual(site.workspaces[0].tests.inputs, ['__tests__/docs.test.mjs'])
  for (const file of [
    'packages/utils/src/__tests__/number.test.ts',
    'packages/render-engine/src/__tests__/contract.test.ts'
  ]) {
    const plan = checks(file).workspaces.find((w) =>
      file.startsWith(w.directory + '/')
    )

    assert.equal(plan.tests.mode, 'related')
    assert.equal(plan.tests.runner.types, undefined)
  }

  assert.deepEqual(
    checks(
      'packages/render-engine/src/__tests__/contract-signatures.type-test.ts'
    ).workspaces[0].tests.inputs,
    ['test:types']
  )
})

test('supervised product commands never execute their own runner tests', () => {
  for (const directory of ['apps/asyra-sim', 'apps/asyra-fieldscope']) {
    const scripts = [...manifests.values()].find(
      (w) => w.directory === directory
    ).manifest.scripts

    assert.match(
      scripts['test:ci'],
      /^python3 scripts\/supervise-tests\.py( --)?$/
    )
    assert.match(scripts['test:supervisor'], /^node --test /)
    const helper = directory + '/scripts/supervise-tests.py'
    const contract = directory + '/scripts/__tests__/supervise-tests.test.mjs'
    const plan = checks(helper, directory + '/src/index.ts')

    assert.deepEqual(
      plan.repositoryScripts.tests.filter((f) => f === contract),
      [contract]
    )
    assert.ok(repositoryTests('daily').includes(contract))
  }
})

test('public API checks consume source exports without a second package build', () => {
  for (const file of [
    'scripts/docs/public-documentation.mjs',
    'docs/public/start/custom-composition.md',
    'packages/core/src/index.ts'
  ]) {
    const plan = checks(file)

    assert.ok(
      plan.repositoryScripts.tests.includes(
        'scripts/docs/__tests__/public-documentation.test.mjs'
      )
    )
    assert.deepEqual(plan.frameworkDeclarations.tasks, [])
    assert.equal(plan.frameworkDeclarations.mode, 'not-selected')
    if (file.startsWith('packages/')) {
      assert.ok(
        plan.workspaces.some(
          (w) => w.directory === 'packages/core' && w.buildTask === 'build:core'
        )
      )
    }
  }
})

test('edited command leaves do not fan out across the product graph', () => {
  for (const [name, task] of [
    ['@asyra/asyra-design', 'test:knowledge'],
    ['@asyra/utils', 'test:unit'],
    ['@asyra/render-engine', 'test:types']
  ]) {
    const base = structuredClone(manifests)
    const owner = base.get(name)

    owner.manifest.scripts[task] += ' --previous'
    const result = classifyChanges(
      [owner.directory + '/package.json'],
      manifests,
      base
    )

    assert.deepEqual(result.unknownPaths, [])
    assert.deepEqual(
      result.workspaceMatrix.map((w) => w.name),
      [name]
    )
    assert.deepEqual(result.workspaceMatrix[0].testSelection.inputs, [task])
    assert.equal(
      result.executionPlan.checks.turboValidation.mode,
      'not-selected'
    )
  }
})

test('suite commands and direct files cannot silently expand or lose evidence', async () => {
  const { runSuites } = await import('../ci/run-suites.mjs')
  const { matchesTestResult } = await import('../ci/ci-script-selection.cjs')
  const owner = manifests.get('@asyra/asyra-design')
  const data = checks(knowledge + 'assessment.mjs').workspaces[0].tests
  const args = []

  const execute = (cmd, argv) => args.push([cmd, ...argv])

  runSuites(process.cwd(), owner, data, execute)
  assert.deepEqual(args, [['yarn', 'workspace', owner.name, 'test:knowledge']])
  for (const inputs of [
    [],
    ['test:e2e'],
    ['test:ci'],
    ['test:knowledge', 'test:knowledge']
  ]) {
    assert.throws(
      () => runSuites(process.cwd(), owner, { ...data, inputs }, execute),
      /Invalid workspace/
    )
  }

  const source = checks(
    design + '/src/init/derived-state/init-path-editing-continuation.ts'
  ).workspaces[0].tests
  const receipt = { mode: source.mode, inputs: source.inputs }

  assert.ok(
    source.runner.files.includes(
      'src/init/__tests__/local-computed-derived-state.test.ts'
    )
  )
  assert.equal(matchesTestResult(source, receipt), false)
  assert.equal(
    matchesTestResult(source, { ...receipt, files: source.runner.files }),
    true
  )
  assert.equal(matchesTestResult(source, { ...receipt, files: [] }), false)
  assert.ok(!source.inputs.includes('test:bundles'))
  const vite = checks(design + '/vite.config.ts').workspaces[0].tests

  assert.ok(vite.inputs.includes('test:bundles'))
  const mixed = checks(
    'apps/asyra-framework-site/app/page.tsx',
    'apps/asyra-framework-site/__tests__/docs.test.mjs'
  )

  assert.equal(mixed.workspaces[0].tests.additional, undefined)
})

test('tooling contracts keep source lint and installer protection separate', async () => {
  const { ESLint } = await import('eslint')
  const lint = new ESLint()

  for (const file of [
    'packages/core/dist/index.js',
    'apps/asyra-framework-site/next-env.d.ts',
    'apps/asyra-framework-site/.next/index.js',
    'tmp/task/scratch.js'
  ]) {
    assert.ok(await lint.isPathIgnored(file), file)
  }

  for (const file of [
    'packages/core/src/index.ts',
    'apps/asyra-design/src/controllers/app.ts',
    '.github/scripts/check.mjs'
  ]) {
    assert.ok(!(await lint.isPathIgnored(file)), file)
  }

  for (const file of ['.prettierrc', '.editorconfig']) {
    assert.equal(checks(file).lint.mode, 'full')
  }

  const rules = checks('apps/asyra-fieldscope/.env.example')

  assert.ok(
    rules.repositoryScripts.tests.includes(
      'scripts/__tests__/workspace-automation.test.mjs'
    )
  )
})

test('cross-suite imports preserve their actual consumers in both directions', async () => {
  const { parserInstall } = await import('../ci-scope.mjs')
  const capture = knowledge + 'capture-source.mjs'
  const data = checks(capture).workspaces[0].tests

  assert.ok(data.inputs.includes('test:knowledge'))
  assert.ok(
    data.runner.files.includes(
      'src/ai/__tests__/server-action-batch-provider.test.ts'
    )
  )
  assert.equal(parserInstall([capture], 'change', [design], {}), 'tools')
  const source = checks(design + '/src/ai/action-batch-endpoint.ts')
    .workspaces[0].tests

  assert.ok(source.inputs.includes('test:knowledge'))
  assert.ok(
    source.runner.files.includes(
      'src/ai/__tests__/server-action-batch-provider.test.ts'
    )
  )
  const drawing = checks(
    design + '/test-data/ai-drawing/taipei-101-live-contract.mjs'
  ).workspaces[0].tests

  assert.ok(drawing.inputs.includes('test:contracts'))
  for (const dependency of [
    'architecture-protocol.mjs',
    'quality.mjs',
    'architecture-101.json'
  ]) {
    const plan = checks(knowledge + dependency)

    assert.ok(
      plan.repositoryScripts.tests.includes(
        knowledge + '__tests__/consultation.test.mjs'
      )
    )
    assert.ok(plan.workspaces[0].tests.inputs.includes('test:knowledge'))
  }
})

test('tool edits and deleted selectors cannot call the scheduled aggregate indirectly', () => {
  const tool = checks(design + '/scripts/native-client-admission.mjs')
    .workspaces[0].tests

  assert.deepEqual(tool.inputs, ['test:contracts'])
  const deleted = checks(design + '/__tests__/removed-contract.test.mjs')
    .workspaces[0].tests

  assert.equal(deleted.runner?.command, 'suites')
  assert.ok(!deleted.inputs.includes('test:bundles'))
  const stale = structuredClone(manifests)

  stale.get('@asyra/asyra-design').manifest.scripts['test:dom'] +=
    ' missing.test.ts'
  const result = classifyChanges(
    [design + '/src/features/pen-tool/feature.ts'],
    stale
  )

  assert.ok(result.unknownPaths.length)
})

test('direct edits preserve the registered DOM environment even under server', async () => {
  const { runDirectTests } = await import('../ci/direct-tests.mjs')
  const file = 'server/__tests__/local-tool-management.test.ts'
  const calls = []

  assert.throws(
    () =>
      runDirectTests(process.cwd(), design, [file], (_cmd, args) => {
        calls.push(args[args.indexOf('--environment') + 1])
        throw new Error('observed runner')
      }),
    /observed runner/
  )
  assert.deepEqual(calls, ['jsdom'])
})

test('ordinary Node entry points exclude every manual file and never dispatch the artwork command', async () => {
  const { ordinaryNodeFiles } = await import('../ci/direct-tests.mjs')
  const { globSync, readFileSync } = await import('node:fs')
  const site = 'apps/asyra-framework-site'
  const scripts = manifests.get('@asyra/asyra-framework-site').manifest.scripts
  const files = ordinaryNodeFiles(process.cwd(), site)
  const { manualWorkspaceTests } = await import('../ci-cadence.mjs')
  const manual = [...manualWorkspaceTests].filter(([file]) =>
    file.startsWith(site + '/')
  )

  for (const f of files) {
    assert.doesNotMatch(
      readFileSync(site + '/' + f, 'utf8'),
      /\btest\.skip\b|\bskip:\s*.*env\.|fetch\(process\.env\.SITE_URL\b/,
      f
    )
  }

  assert.deepEqual(
    files,
    globSync('__tests__/*.test.mjs', { cwd: site })
      .filter(
        (f) =>
          !manualWorkspaceTests.has(site + '/' + f) &&
          !browserTests.has(site + '/' + f)
      )
      .sort()
  )
  const artwork = manual
    .filter(([, owner]) => owner === 'LOCAL_ARTWORK_TESTS')
    .map(([file]) => file.slice(site.length + 1))

  assert.deepEqual(
    scripts['test:artwork:local'].split(' ').slice(3).sort(),
    artwork.sort()
  )
  assert.ok(manual.some(([, owner]) => owner === 'SITE_URL'))
  assert.ok(manual.some(([, owner]) => owner === 'STATIC_EXPORT_TEST_ENABLED'))
  assert.equal(scripts['test:ci'], 'node ../../scripts/ci/direct-tests.mjs')
  assert.equal(scripts['test:local'], scripts['test:ci'])
  const mixed = checks(
    site + '/app/page.tsx',
    site + '/__tests__/docs.test.mjs'
  )

  assert.equal(mixed.workspaces[0].tests.additional, undefined)
})

test('bundle fixtures run the production oracles without the rest of Design', () => {
  assert.deepEqual(
    checks(design + '/scripts/production-bundle.mjs').workspaces[0].tests
      .inputs,
    ['test:bundles']
  )
})

function declarationImpact({
  edit,
  lockEdit,
  options,
  extra = [],
  scripts = true
} = {}) {
  const base = structuredClone(manifests)
  const head = structuredClone(manifests)
  const name = '@asyra/utils'
  const before = base.get(name).manifest
  const after = head.get(name).manifest

  Reflect.deleteProperty(before.devDependencies, '@types/lodash')
  if (scripts) {
    before.scripts['test:ci'] = 'yarn test:types'
  }

  before.dependencies.lodash = '^4'
  after.dependencies.lodash = '^4'
  after.devDependencies['@types/lodash'] = '^4'
  edit?.(after)
  base.get(name).dependencySpecs = dependencySpecs(before)
  head.get(name).dependencySpecs = dependencySpecs(after)
  const baseLock = [
    '__metadata:\n  version: 8',
    '"@types/lodash@npm:^4":\n  resolution: "@types/lodash@npm:4.17.25"',
    '"lodash@npm:^4":\n  resolution: "lodash@npm:4.18.1"',
    '"@asyra/utils@workspace:*, @asyra/utils@workspace:packages/utils":\n  dependencies:\n    lodash: "npm:^4"',
    '"@asyra/asyra-design@workspace:apps/asyra-design":\n  dependencies:\n    "@asyra/utils": "workspace:*"'
  ].join('\n')
  const lock = baseLock.replace(
    '    lodash:',
    '    "@types/lodash": "npm:^4"\n    lodash:'
  )

  return classifyChanges(
    ['packages/utils/package.json', 'yarn.lock', ...extra],
    head,
    base,
    new Map(),
    new Map(),
    [],
    [],
    {
      ...options,
      inputChanges: {
        baseRoot: {},
        headRoot: {},
        baseLock,
        headLock: lockEdit ? lockEdit(lock) : lock
      }
    }
  )
}

test('an existing declaration added to a package keeps its own checks and test command changes', () => {
  for (const scenario of [
    {},
    { scripts: false },
    { options: { local: true } }
  ]) {
    const result = declarationImpact(scenario)
    const { checks } = result.executionPlan

    assert.deepEqual(result.unknownPaths, [])
    assert.deepEqual(
      result.workspaceMatrix.map((w) => w.name),
      ['@asyra/utils']
    )
    assert.equal(result.workspaceMatrix[0].testSelection.mode, 'full')
    assert.equal(checks.securityAudit.mode, 'full')

    if (!scenario.options?.local) {
      const scheduling = workflowScheduling(result)

      assert.equal(scheduling.workspaceInstall, 'focus')
      assert.equal(scheduling.sharedInstall, 'project')
    }

    assert.equal(checks.turboValidation.mode, 'full')
    assert.deepEqual(checks.dependencyValidation.directories, [
      'packages/utils'
    ])
    assert.deepEqual(checks.e2e.selected, [])
    assert.deepEqual(checks.productionArtifacts.postMergeApps, [])
    assert.deepEqual(checks.productionArtifacts.apps, [])
  }

  assert.deepEqual(declarationImpact({ options: { artifactsOnly: true } }), {
    apps: [],
    postMergeApps: []
  })
})

test('declaration routing preserves downstream checks for mixed or unproven changes', () => {
  for (const scenario of [
    { edit: (m) => (m.dependencies.lodash = '^5') },
    { edit: (m) => (m.devDependencies.typescript = '^6') },
    { edit: (m) => (m.exports['.'].default = './dist/other.js') },
    { edit: (m) => (m.scripts['build:utils'] = 'tsc --strict') },
    { edit: (m) => (m.devDependencies['@types/lodash'] = 'npm:other@^4') },
    { lockEdit: (lock) => lock.replace('4.17.25', '4.17.26') },
    { lockEdit: (lock) => lock.replace('4.18.1', '4.18.2') },
    {
      lockEdit: (lock) =>
        lock.replace('  dependencies:', '  version: 2\n  dependencies:')
    },
    { extra: ['packages/utils/src/setter.ts'] }
  ]) {
    const result = declarationImpact(scenario)

    assert.deepEqual(result.unknownPaths, [])
    assert.ok(result.workspaceMatrix.some((w) => w.directory === design))
    if (!scenario.extra) {
      assert.equal(workflowScheduling(result).workspaceInstall, 'project')
    }

    assert.ok(
      result.executionPlan.checks.productionArtifacts.postMergeApps.length
    )
  }
})
