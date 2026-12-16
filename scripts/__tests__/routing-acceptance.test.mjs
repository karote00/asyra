import './routing-proof.mjs'
import './operations/routing.cases.mjs'
import './operations/history.cases.mjs'
import './cross-push.cases.mjs'
import './revision-impact.cases.mjs'
import './revision-groups.cases.mjs'
import './revision-tests.cases.mjs'
import './revision-inputs.cases.mjs'
import './checkout-reuse.cases.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {
  classifyChanges,
  readWorkspaceManifests,
  workflowScheduling
} from '../ci-scope.mjs'
import {
  validPullRequestPlan,
  sourceChecksOnly,
  browserTests
} from '../ci/pull-request-policy.cjs'
import { reviewSourceTests } from '../ci/source-test-boundary.mjs'
import { browserKeys } from '../ci/browser-freshness.mjs'
import {
  localCheckCommands,
  selectLocalValidation
} from '../local-validation-inputs.mjs'
import { workspaceFixture } from './local-validation-fixtures.mjs'
import {
  matchesTestResult,
  validRepositoryScriptPlan
} from '../ci/ci-script-selection.cjs'
import { runTestFiles, repositoryTests } from '../run-repository-tests.mjs'
import { replayRouting, coversEdit } from './routing-inventory.mjs'

const workspaces = readWorkspaceManifests(process.cwd())
const design = 'apps/asyra-design'
const bundle = design + '/scripts/production-bundle.mjs'
const browser = design + '/e2e/app.spec.ts'
const whiteboard =
  'apps/asyra-whiteboard/src/init/__tests__/environment.test.ts'
const runner = 'scripts/ci/run-browser-discovery.mjs'
const config = 'scripts/ci/browser-contracts.config.mjs'
const reporter = 'scripts/ci/node-test-reporter.mjs'
const ordinary = 'scripts/__tests__/routing-acceptance.test.mjs'

function classify(files, options = {}) {
  const result = classifyChanges(
    files,
    workspaces,
    workspaces,
    new Map(),
    new Map(),
    undefined,
    undefined,
    options
  )

  assert.deepEqual(result.unknownPaths, [], files.join(', '))

  return result
}

function selections(files) {
  const { workspaceMatrix, executionPlan } = classify(files)

  assert.equal(validPullRequestPlan(executionPlan), true)

  return workspaceMatrix
    .filter((w) => w.testSelection.mode !== 'not-selected')
    .map((w) => [w.directory, w.testSelection.mode, w.testSelection.inputs])
}

function violations(code) {
  return reviewSourceTests([{ file: ordinary, pullRequest: 'affected' }], {
    sources: new Map([[ordinary, code]])
  }).violations
}

test('1. Completeness - reconcile the inventory and replay every validation input', (t) =>
  replayRouting(t, workspaces))

test('1. Completeness - routing changes run the same acceptance files once each', () => {
  const inventory = 'scripts/__tests__/validation-inventory.test.mjs'
  const files = [ordinary, inventory]
  const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8'))

  assert.equal(
    scripts['validate:routing'],
    'node scripts/run-repository-tests.mjs routing'
  )
  assert.deepEqual(repositoryTests('routing'), files)
  const command = classify(['package.json'], {
    inputChanges: {
      baseRoot: { scripts: {} },
      headRoot: { scripts: { 'validate:routing': scripts['validate:routing'] } }
    }
  })

  assert.equal(workflowScheduling(command).checkInstall, 'tools')
  assert.equal(
    command.executionPlan.checks.turboValidation.mode,
    'not-selected'
  )
  assert.deepEqual(command.executionPlan.checks.repositoryScripts.tests, [
    ...files,
    'scripts/docs/__tests__/public-source-map.test.mjs'
  ])

  for (const input of [
    'scripts/ci-scope.mjs',
    'scripts/test-impact-workspaces.mjs',
    'scripts/workspace-catalog.mjs',
    'scripts/ci/source-test-links.mjs',
    'eslint.config.js',
    'apps/asyra-design/tsconfig.pen-handoff.json',
    'scripts/deps-validate.js',
    runner,
    'scripts/__tests__/routing-inventory.mjs',
    '.github/workflows/main.yml'
  ]) {
    const selected =
      classify([input]).executionPlan.checks.repositoryScripts.tests ?? []

    assert.deepEqual(
      selected.filter((f) => files.includes(f)).sort(),
      files,
      input
    )
  }

  for (const file of files) {
    assert.deepEqual(
      classify([file]).executionPlan.checks.repositoryScripts.tests,
      [file]
    )
  }

  for (const input of [
    browser,
    whiteboard,
    '.gitignore',
    '.github/workflows/design-cloudflare.yml'
  ]) {
    const selected =
      classify([input]).executionPlan.checks.repositoryScripts.tests ?? []

    assert.ok(!selected.some((f) => files.includes(f)), input)
  }
})

test('1. Completeness - unrelated successful checks cannot stand in for a missing test', () => {
  const row = { file: whiteboard }
  const plan = classify([whiteboard, bundle])

  assert.ok(coversEdit(row, plan))
  plan.workspaceMatrix = plan.workspaceMatrix.filter(
    (w) => w.directory === design
  )
  assert.equal(coversEdit(row, plan), false)
})

test('1. Completeness - the hosted collector rejects a missing routing file even with green sibling tests', () => {
  for (const input of [
    'scripts/ci/browser-freshness.mjs',
    'scripts/local-validation-inputs.mjs',
    '.github/workflows/main.yml'
  ]) {
    const { executionPlan: plan } = classify([input])

    assert.ok(validRepositoryScriptPlan(plan))
    for (const test of repositoryTests('routing')) {
      const incomplete = structuredClone(plan)
      const scripts = incomplete.checks.repositoryScripts

      scripts.tests = scripts.tests.filter((file) => file !== test)
      assert.equal(validRepositoryScriptPlan(incomplete), false, test)
    }
  }
})

test('2. Necessity - metadata, browser inputs and focused changes cannot broaden ordinary tests', () => {
  const before = structuredClone(workspaces)
  const after = structuredClone(workspaces)

  verifyProjectSelection()
  const owner = '@asyra/asyra-bim'
  const manifest = 'apps/asyra-bim/package.json'
  const lint = 'node ../../node_modules/eslint/bin/eslint.js src scripts *.ts'

  before.get(owner).manifest.scripts.lint = lint + ' e2e'
  after.get(owner).manifest.scripts.lint = lint.replace('*.ts', "'*.ts'")
  const source = classifyChanges([manifest], after, before)

  assert.deepEqual(
    source.workspaceMatrix.map((w) => w.name),
    []
  )
  assert.ok(
    source.executionPlan.checks.repositoryScripts.tests.includes(ordinary)
  )
  after.get(owner).manifest.scripts.lint =
    'node ../../node_modules/eslint/bin/eslint.js src'
  assert.ok(classifyChanges([manifest], after, before).workspaceMatrix.length)
  assert.deepEqual(selections(['.gitignore']), [])
  assert.deepEqual(selections([browser]), [])
  for (const input of [
    design + '/tsconfig.browser-handoff.json',
    design + '/__tests__/playwright-handoff.cases.mjs'
  ]) {
    assert.deepEqual(selections([input]), [], input)
    assert.deepEqual(selections([bundle, input]), selections([bundle]), input)
    const { executionPlan } = classify([input], { local: true, e2eOnly: true })

    assert.deepEqual(executionPlan.checks.e2e.discovery, [
      design + '/__tests__/playwright-config.test.mjs'
    ])
  }

  assert.deepEqual(selections([bundle]), [[design, 'files', ['test:bundles']]])
  const supervisor = classify([
    'apps/asyra-fieldscope/scripts/supervise-tests.py'
  ])

  assert.deepEqual(supervisor.executionPlan.checks.repositoryScripts.tests, [
    'apps/asyra-fieldscope/scripts/__tests__/supervise-tests.test.mjs'
  ])
  assert.deepEqual(supervisor.relationshipMap.fieldscopeProfileGroups, {
    source: [],
    heavy: [],
    remaining: []
  })
})

test('3. Required coverage - an explicit local preview exercises each changed discovery runner', (t) => {
  const { root, base } = workspaceFixture(t)
  const cases = [
    [runner, [...browserTests]],
    [config, [...browserTests].filter((f) => f.endsWith('.test.ts'))],
    [reporter, [...browserTests].filter((f) => f.endsWith('.test.mjs'))]
  ]

  for (const [file, expected] of cases) {
    const plan = selectLocalValidation({
      repositoryRoot: root,
      inputs: { baseRevision: base, headRevision: base, changedPaths: [file] },
      e2e: true
    })
    const commands = localCheckCommands(
      plan,
      path.join(root, 'tmp/preview'),
      root
    )

    assert.ok(expected.length, file)
    assert.deepEqual(
      commands.map((c) => c.id),
      ['e2e-discovery'],
      file
    )
    assert.deepEqual(commands[0].args, [runner, ...expected.sort()], file)
    assert.ok(validPullRequestPlan(classify([file]).executionPlan))
  }
})

test('4. Isolation - runtime rejects computed package loads before evaluating any module body', () => {
  const code = [
    "import { registerHooks } from 'node:module'",
    "import assert from 'node:assert/strict'",
    "import { pathToFileURL } from 'node:url'",
    "const names=['playwright','playwright-core','@playwright/test','puppeteer']",
    "const urls=names.flatMap(name=>['node_modules/', 'apps/demo/node_modules/'].map(prefix=>pathToFileURL(prefix+name+'/index.js').href))",
    "registerHooks({resolve(spec,ctx,next){return urls.includes(spec)?{url:spec,shortCircuit:true}:next(spec,ctx)},load(url,ctx,next){if(urls.includes(url))return {shortCircuit:true,format:'module',source:'export default 1'};return next(url,ctx)}})",
    "await import('./scripts/ci/source-test-guard.cjs')",
    'for (const url of urls) await assert.rejects(import(url),/Forbidden source-test execution/)',
    "await import('node:path')"
  ].join('\n')
  const result = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', code],
    {
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: '' }
    }
  )

  assert.equal(result.status, 0, result.stderr)
})

test('4. Isolation - PR and local source plans exclude browser work while schedule owners remain active', () => {
  for (const file of [browser, ...browserTests]) {
    const plan = classify([file]).executionPlan

    assert.ok(validPullRequestPlan(plan), file)
    assert.equal(
      plan.checks.repositoryScripts.tests?.includes(file) ?? false,
      false
    )
  }

  const local = classify([browser, config, runner], {
    local: true,
    sourceOnly: true
  }).executionPlan

  assert.ok(local.localOnly)
  assert.ok(sourceChecksOnly(local))
  for (const cadence of ['daily', 'weekly', 'release']) {
    const planned = classify([], { cadence })

    assert.deepEqual(
      planned.executionPlan.checks.e2e.discovery,
      [...browserTests].sort()
    )
    assert.equal(
      planned.executionPlan.checks.repositoryScripts.mode,
      cadence === 'daily' ? 'files' : 'full'
    )
    const profiles = planned.relationshipMap.fieldscopeProfileGroups
    const inventory = fs.globSync('src/**/*.profile.test.ts', {
      cwd: 'apps/asyra-fieldscope'
    })

    if (cadence === 'daily') {
      assert.deepEqual(profiles.heavy, [])
    } else {
      assert.deepEqual(Object.values(profiles).flat().sort(), inventory.sort())
    }

    assert.ok(
      profiles.source.includes(
        'src/domain/__tests__/crop-models.source.profile.test.ts'
      )
    )
  }
})

test('5. Recursion - child process aliases and implicit whole-suite discovery must be rejected', () => {
  for (const source of [
    "import {execFileSync} from 'node:child_process';execFileSync(process.execPath,['--test'])",
    "import {execSync} from 'node:child_process';execSync('node --test --test-concurrency=1')",
    "import {spawnSync} from 'node:child_process';spawnSync('sh', ['-c','node --test'])",
    "import {execSync} from 'node:child_process';execSync('node --test only.mjs && node --test')",
    "import {execSync} from 'node:child_process';execSync('node --test --test-reporter custom.mjs')",
    "import {execSync} from 'node:child_process';execSync('node --test --import setup.mjs')",
    "import {execFileSync} from 'node:child_process';execFileSync('node',['--import=./e2e/hooks.mjs','--test','only.mjs'])",
    "import {execFileSync} from 'node:child_process';const run=execFileSync;run('yarn',['playwright','test'])",
    "const { spawn: launch }=require('node:child_process');launch('node',['--test'])",
    "import * as cp from 'node:child_process';const invoke=cp.spawnSync;const start=invoke;start('vitest',['run'])",
    "import {spawnSync} from 'node:child_process';spawnSync('node',['--test','**/*.test.mjs'])"
  ]) {
    assert.ok(violations(source).length, source)
  }

  for (const source of [
    "import {spawnSync} from 'node:child_process';spawnSync('node',['--test','--test-name-pattern=^a b$','only.mjs'])",
    "import {execSync} from 'node:child_process';execSync('node --test --test-name-pattern=\"^a | b$\" only.mjs')"
  ]) {
    assert.deepEqual(violations(source), [], source)
  }

  assert.deepEqual(
    violations("const message='node --test'; console.log(message)"),
    []
  )
})

test('6. Composition - mixed edits retain exact owner selections in either order', () => {
  const files = [bundle, whiteboard, browser, '.gitignore']
  const expected = [
    [design, 'files', ['test:bundles']],
    ['apps/asyra-whiteboard', 'related', [whiteboard]]
  ]

  for (const order of [files, [...files].reverse()]) {
    assert.deepEqual(selections(order), expected)
  }
})

test('7. Freshness - independent changes keep evidence and a changed dependency invalidates its consumer', (t) => {
  const { root, write, base } = workspaceFixture(t)
  const input = {
    repositoryRoot: root,
    inputs: { baseRevision: base, headRevision: base, changedPaths: [] },
    e2e: true
  }
  const plan = selectLocalValidation(input)
  const commands = ['@fixture/client', '@fixture/helper'].map((id) => ({
    id,
    executable: 'yarn',
    args: ['build'],
    env: {},
    evidence: { type: 'workspace' }
  }))

  const keys = () => browserKeys(plan, commands, root, {})

  const before = keys()

  write('apps/client/README.md', 'only documentation')
  assert.deepEqual(keys(), before)
  write('apps/client/src/index.ts', 'export const changed = true')
  const after = keys()

  assert.notEqual(after[0], before[0])
  assert.equal(after[1], before[1])
  write('packages/example/src/index.ts', 'export const shared = true')
  assert.ok(keys().every((key, i) => key !== after[i]))
})

test('7. Freshness - discovery keys track the selected adapter and its shared entry', (t) => {
  const { root, base, write } = workspaceFixture(t, { withDesign: true })
  const plan = selectLocalValidation({
    repositoryRoot: root,
    inputs: { baseRevision: base, headRevision: base, changedPaths: [runner] },
    e2e: true
  })
  const node = design + '/__tests__/playwright-config.test.mjs'
  const vitest = design + '/scripts/__tests__/execution-continuity.test.ts'
  const commands = [node, vitest].map((file) => ({
    id: 'e2e-discovery',
    executable: process.execPath,
    args: [runner, file],
    env: {},
    evidence: { type: 'exit' }
  }))

  for (const file of [config, reporter, runner]) {
    write(file, 'export const version=1')
  }

  const keys = () => browserKeys(plan, commands, root, {})

  const before = keys()

  write(config, 'export const version=2')
  const first = keys()

  assert.equal(first[0], before[0])
  assert.notEqual(first[1], before[1])
  write(reporter, 'export const version=2')
  const second = keys()

  assert.notEqual(second[0], first[0])
  assert.equal(second[1], first[1])
  const helper = 'scripts/ci/adapter-helper.mjs'

  write(helper, 'export const version=1')
  write(config, "export * from './adapter-helper.mjs'")
  const third = keys()

  assert.equal(third[0], second[0])
  assert.notEqual(third[1], second[1])
  write(helper, 'export const version=2')
  const fourth = keys()

  assert.equal(fourth[0], third[0])
  assert.notEqual(fourth[1], third[1])
  write(runner, 'export const version=2')
  assert.ok(keys().every((key, i) => key !== fourth[i]))
})

test('8. Failure handling - reject empty, partial, duplicate and expanded selections and propagate failure', () => {
  const files = [
    'scripts/__tests__/ci-scope.test.mjs',
    'scripts/__tests__/ci-cadence.test.mjs'
  ]
  const selection = { mode: 'files', inputs: files }

  for (const inputs of [
    [],
    files.slice(1),
    [files[0], files[0]],
    [...files, ordinary]
  ]) {
    assert.equal(matchesTestResult(selection, { mode: 'files', inputs }), false)
  }

  assert.equal(matchesTestResult(selection, selection), true)
  for (const inputs of [[], [ordinary, ordinary], ['unknown.test.mjs']]) {
    assert.throws(
      () => runTestFiles(inputs, () => assert.fail('unexpected call')),
      /Empty, missing, duplicate or unregistered/
    )
  }

  assert.throws(
    () =>
      runTestFiles(files, () => {
        throw Error('failed subprocess')
      }),
    /failed subprocess/
  )
})

test('9. Work counts - one producer per prerequisite and one invocation per requested file', () => {
  const workflow = classify(['docs/ai/workflows/local-affected-validation.md'])

  assert.ok(
    workflow.executionPlan.checks.repositoryScripts.tests.includes(
      'scripts/__tests__/pull-request-browser.test.mjs'
    )
  )
  assert.equal(workflowScheduling(workflow).checkInstall, 'tools')
  const broad = classify(['tsconfig.json'])
  const groups = workflowScheduling(broad).workspaceMatrix

  assert.ok(groups.length < broad.workspaceMatrix.length)
  assert.deepEqual(
    groups.flatMap((group) => group.members).sort(),
    broad.workspaceMatrix.map((w) => w.name).sort()
  )
  const jobs = workflowScheduling(classify([bundle, whiteboard]))

  assert.ok(jobs.workspaceBuilds.length > 0)
  assert.equal(new Set(jobs.workspaceBuilds).size, jobs.workspaceBuilds.length)
  const files = [
    'scripts/__tests__/ci-scope.test.mjs',
    'scripts/__tests__/ci-cadence.test.mjs'
  ]
  const calls = []

  runTestFiles(files, (_executable, args) =>
    calls.push(args.filter((arg) => files.includes(arg)))
  )
  assert.deepEqual(calls, [files])
})

test('8. Failure handling - routing files alone cannot substitute for executed named cases', async (t) => {
  const { runRepositoryScripts } = await import('../run-ci-checks.mjs')
  const { validCheckResults } = await import('../ci/scope-results.cjs')
  const { identity, checkResultsFor } = await import('./workflow-fixtures.cjs')
  const scope = { ...classify(['scripts/ci/command-inventory.mjs']), identity }
  const { repositoryScripts: selection } = scope.executionPlan.checks
  const evidence = checkResultsFor(scope)
  const result = evidence.checks.repositoryScripts

  delete result.routingCases
  assert.equal(validCheckResults(scope, identity, evidence), false)
  assert.throws(
    () => runRepositoryScripts(selection, () => undefined),
    /routing/
  )
  const { requiredCases } = await import('../ci/routing-contract.cjs')
  const messages = t.mock.method(console, 'log', () => undefined)
  const completed = runRepositoryScripts(selection, () =>
    JSON.stringify(requiredCases)
  )

  assert.equal(messages.mock.callCount(), 0)
  Object.assign(result, completed)
  assert.equal(validCheckResults(scope, identity, evidence), true)
  result.routingCases = [
    ...requiredCases.slice(1),
    '1. Unrelated successful assertion'
  ]
  assert.equal(validCheckResults(scope, identity, evidence), false)
})

function verifyProjectSelection() {
  const file = 'apps/asyra-office/tsconfig.json'
  const base = {
    compilerOptions: { strict: true },
    include: ['src', 'e2e', 'playwright.config.ts']
  }
  const source = { ...base, include: ['src'] }

  function plan(head, extra = [], e2eOnly = false) {
    return classifyChanges(
      [file, ...extra],
      workspaces,
      workspaces,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        local: true,
        e2eOnly,
        inputChanges: { projects: { [file]: { base, head } } }
      }
    )
  }

  const scoped = plan(source)
  const [workspace] = scoped.workspaceMatrix

  assert.deepEqual(scoped.unknownPaths, [])
  assert.equal(scoped.workspaceMatrix.length, 1)
  assert.equal(workspace.buildTask, 'react:build')
  assert.equal(workspace.testSelection.mode, 'not-selected')
  assert.equal(
    plan(source, [], true).workspaceMatrix[0].e2eSelection.mode,
    'not-selected'
  )
  assert.deepEqual(scoped.relationshipMap.productionApps, [])
  for (const head of [
    { ...source, compilerOptions: { strict: false } },
    { ...source, exclude: ['src'] },
    { ...source, include: ['server'] },
    { ...source, extends: './other.json' }
  ]) {
    const [ownerProject] = plan(head).workspaceMatrix

    assert.notEqual(ownerProject.testSelection.mode, 'not-selected')
    assert.notEqual(
      plan(head, [], true).workspaceMatrix[0].e2eSelection.mode,
      'not-selected'
    )
  }

  const mixed = plan(source, ['apps/asyra-office/src/main.tsx'])

  assert.notEqual(mixed.workspaceMatrix[0].testSelection.mode, 'not-selected')
  assert.notEqual(
    plan(source, ['apps/asyra-office/src/main.tsx'], true).workspaceMatrix[0]
      .e2eSelection.mode,
    'not-selected'
  )
}
