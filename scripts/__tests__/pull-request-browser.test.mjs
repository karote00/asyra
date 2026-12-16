import { browserTests } from '../ci/pull-request-policy.cjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import yaml from 'js-yaml'
import {
  classifyChanges,
  readWorkspaceManifests,
  workflowScheduling
} from '../ci-scope.mjs'
import {
  readValidationPlan,
  validationCheckCommands
} from '../validation-checks.mjs'
import { testCadence } from '../ci-cadence.mjs'
import {
  selectLocalValidation,
  localCheckCommands
} from '../local-validation-inputs.mjs'
import { execFileSync } from 'node:child_process'
import { resolveWorkspaceEvidence } from '../ci/workspace-entry.mjs'
import { testInventory, validateSchedule } from '../ci/cadence-inventory.mjs'
import { verifyLocalBrowserResult } from '../ci/local-browser.mjs'
import { makeScope, assess, envelopes } from './workflow-fixtures.cjs'

const manifests = readWorkspaceManifests(process.cwd())

const classify = (files, options = {}) =>
  classifyChanges(
    files,
    manifests,
    manifests,
    new Map(),
    new Map(),
    undefined,
    undefined,
    options
  )

const design = 'apps/asyra-design'
const pen = design + '/src/features/pen-tool/feature.ts'
const discovery = 'scripts/__tests__/browser-discovery.test.mjs'

const isConsumer = (w) =>
  testCadence.browserChecks.consumerWorkspaces.includes(w.directory)

const sdk = [...manifests.values()].filter(isConsumer)
const browserFiles = Object.entries(testCadence.browser).map(
  ([dir, b]) => dir + '/' + b.daily[0]
)
const consumerFiles = sdk.map((w) => w.directory + '/package.json')
const mixed = [
  pen,
  ...browserFiles,
  ...consumerFiles,
  discovery,
  'apps/asyra-design/playwright.collaboration.config.ts'
]

function noBrowsers(result) {
  const { checks } = result.executionPlan

  assert.deepEqual(result.unknownPaths, [])
  assert.deepEqual(checks.e2e.selected, [])
  assert.deepEqual(checks.e2e.functionalFiles, [])
  assert.deepEqual(checks.e2e.functionalCases, [])
  assert.deepEqual(checks.e2e.workspaces, [])
  assert.deepEqual(checks.e2e.bimBrowser.files, [])
  assert.deepEqual(checks.e2e.bimLandmarks, [])
  assert.deepEqual(checks.e2e.bimHardware, [])
  assert.deepEqual(checks.productionArtifacts.apps, [])
  assert.equal(result.designE2ERequired, false)
  assert.ok(!checks.repositoryScripts.tests?.includes(discovery))
  for (const w of result.workspaceMatrix) {
    assert.equal(w.e2eSelection.mode, 'not-selected', w.directory)
    assert.deepEqual(w.e2eSelection.inputs, [])
    if (isConsumer(w)) {
      assert.equal(w.testSelection.mode, 'not-selected', w.directory)
    }
  }

  const commands = validationCheckCommands(
    readValidationPlan(result),
    'unused',
    process.cwd(),
    { repository: 'owner/repo' }
  )

  assert.deepEqual(
    commands.filter((c) => c.id.startsWith('e2e-')),
    []
  )
}

test('pull requests never admit Design, app, SDK or production browser jobs even for mixed changes and shared setup', () => {
  for (const files of [
    mixed,
    ['tsconfig.json'],
    [design + '/app-environment.mjs'],
    [pen],
    ...browserFiles.map((f) => [f]),
    ...consumerFiles.map((f) => [f])
  ]) {
    noBrowsers(classify(files))
  }

  const plan = classify(mixed)

  assert.equal(plan.workspaceMatrix.filter(isConsumer).length, sdk.length)
  assert.ok(
    plan.workspaceMatrix.find((w) => w.directory === design).testSelection
      .mode !== 'not-selected'
  )
  assert.ok(
    plan.executionPlan.checks.productionArtifacts.postMergeApps.includes(
      'asyra-design'
    )
  )
})

test('the source SDK runs under hosted worker policy while installed consumers stay browser-only', () => {
  const scope = classify([
    'sdk/fieldscope/src/domain/crop-models.ts',
    'sdk/design/package.json'
  ])
  const { relationshipMap, relationshipMapDigest } = scope
  const identity = { repository: 'hosted' }
  const evidence = {
    version: 2,
    identity,
    relationshipMap,
    relationshipMapDigest
  }

  for (const [directory, task] of [
    ['sdk/fieldscope', 'test:ci'],
    ['sdk/design', 'test:e2e:consumer']
  ]) {
    const entry = scope.workspaceMatrix.find((w) => w.directory === directory)

    assert.equal(entry.testTask, task)
    assert.equal(
      entry.testSelection.mode === 'not-selected',
      task === 'test:e2e:consumer'
    )
    resolveWorkspaceEvidence(entry, evidence, identity, relationshipMapDigest)
  }
})

test('a browser-only SDK test task cannot run through the ordinary test step on a PR', () => {
  for (const owner of sdk) {
    const result = classify([owner.directory + '/package.json'])
    const entry = result.workspaceMatrix.find((w) => w.name === owner.name)

    assert.ok(entry.buildTask)
    assert.equal(entry.testSelection.mode, 'not-selected')
  }
})

test('PR providers are denied before setup even if scope outputs are widened', () => {
  const workflow = (name) =>
    yaml.load(fs.readFileSync('.github/workflows/' + name + '.yml', 'utf8'))
      .jobs

  const jobs = workflow('main')

  for (const id of [
    'design-e2e',
    'production-artifacts',
    'bim-browser',
    'bim-landmarks'
  ]) {
    assert.match(jobs[id].if, /github.event_name != 'pull_request' &&/)
    assert.doesNotMatch(jobs[id].if, /pull_request.draft/)
  }

  for (const job of [
    ...Object.values(workflow('e2e')),
    ...Object.values(workflow('production-artifacts'))
  ]) {
    assert.match(job.if, /github.event_name != 'pull_request' &&/)
  }
})

test('PR source workers preload the boundary and profile shards execute only the selected proof', () => {
  const jobs = (name) =>
    yaml.load(fs.readFileSync('.github/workflows/' + name + '.yml', 'utf8'))
      .jobs

  const main = jobs('main')
  const profile = jobs('fieldscope-profile').profile

  assert.ok(!profile.steps.some((step) => step.run?.includes('node --test')))
  for (const [job, command] of [
    [main['source-checks'], 'validation-checks.mjs --check "$CHECK_ID"'],
    [main['workspace-validation'], 'validation-checks.mjs --check'],
    [main['workspace-builds'], 'workspace-builds.mjs'],
    [profile, 'yarn turbo run'],
    [profile, 'run-profile-groups.py']
  ]) {
    const step = job.steps.find((step) => step.run?.includes(command))

    assert.match(
      step.env.NODE_OPTIONS,
      /github.event_name == 'pull_request'.*--require=.*source-test-guard\.cjs/
    )
  }
})

test('the scheduler refuses a local browser plan even if it was computed from the same tree', () => {
  const local = classify(mixed, { local: true })

  assert.ok(local.executionPlan.checks.e2e.selected.includes('functional'))
  assert.throws(() => workflowScheduling(local), /browser|local/i)
  assert.throws(
    () =>
      validationCheckCommands(
        readValidationPlan(local),
        'unused',
        process.cwd(),
        { repository: 'owner/repo' }
      ),
    /browser|local/i
  )
})

test('daily and weekly still own browser suites, SDK consumers and production verification', () => {
  for (const cadence of ['daily', 'weekly']) {
    const plan = classify([], { cadence })

    assert.equal(plan.executionPlan.checks.e2e.selected.length, 3)
    assert.ok(plan.executionPlan.checks.productionArtifacts.apps.length)
    assert.ok(
      plan.executionPlan.checks.e2e.discovery.includes(discovery) &&
        !plan.executionPlan.checks.repositoryScripts.tests?.includes(discovery)
    )
    for (const owner of sdk) {
      assert.equal(
        plan.workspaceMatrix.find((w) => w.name === owner.name).testSelection
          .mode,
        'full'
      )
    }

    assert.ok(plan.workspaceMatrix.some((w) => w.e2eSelection.inputs.length))
    workflowScheduling(plan)
  }
})

const head = execFileSync('git', ['rev-parse', 'HEAD'], {
  encoding: 'utf8'
}).trim()

const preview = (changedPaths) => {
  const inputs = { baseRevision: head, headRevision: head, changedPaths }
  const plan = selectLocalValidation({ inputs, e2e: true })

  return { plan, commands: localCheckCommands(plan, 'unused') }
}

test('production proof is reusable per app and rebuilds only a newly required producer', async (t) => {
  const { plan, commands } = preview([
    pen,
    'apps/asyra-framework-site/lib/content.mjs'
  ])
  const apps = commands.filter((c) => c.env.ARTIFACT_APPS)

  assert.deepEqual(
    apps.map((c) => JSON.parse(c.env.ARTIFACT_APPS)),
    [['asyra-design'], ['asyra-framework']]
  )
  assert.equal(new Set(apps.map((c) => c.id)).size, 2)
  for (const command of apps) {
    assert.match(command.id, /^e2e-production-[a-f0-9]{16}$/)
  }

  const { beginBrowserAttempt, reusableBrowserChecks, sealBrowserRun } =
    await import('../ci/browser-receipts.mjs')

  fs.mkdirSync('tmp/local-runner-fixtures', { recursive: true })
  const root = fs.mkdtempSync('tmp/local-runner-fixtures/production-')

  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const browserKeys = commands.map((_, i) => i.toString(16).padStart(64, '0'))
  const prior = {
    id: 'first',
    root,
    plan: { authority: 'local', e2eOnly: true, commands, browserKeys },
    result: {
      authority: 'local',
      status: 'passed',
      sourceVerified: true,
      checks: commands.map((c, i) => ({
        id: c.id,
        executable: c.executable,
        args: c.args,
        logPath: root + '/first/' + i + '.log',
        browserKey: browserKeys[i],
        status: 'passed',
        exitCode: 0
      }))
    }
  }

  fs.mkdirSync(root + '/first')
  browserKeys.forEach((key, index) =>
    beginBrowserAttempt(root + '/first', index, key)
  )
  const directory = root + '/first'

  for (const [i, c] of commands.entries()) {
    fs.writeFileSync(prior.result.checks[i].logPath, 'completed')
    if (['workspace', 'playwright'].includes(c.evidence.type)) {
      c.evidence.path = directory + '/' + i + '.json'
      fs.writeFileSync(c.evidence.path, '{}')
    }
  }

  fs.writeFileSync(directory + '/plan.json', JSON.stringify(prior.plan))
  fs.writeFileSync(directory + '/scope-evidence.json', '{}')
  assert.throws(() => sealBrowserRun(directory, prior.result), /local-builds/)
  fs.writeFileSync(
    directory + '/local-builds.json',
    JSON.stringify({
      names: commands
        .filter((c) => c.evidence.type === 'workspace')
        .map((c) => c.id)
    })
  )
  prior.result.digest = sealBrowserRun(directory, prior.result)
  fs.writeFileSync(root + '/first/result.json', JSON.stringify(prior.result))
  const hits = reusableBrowserChecks(
    {
      ...plan,
      browserKeys: commands.map((c, i) =>
        c === apps[1] ? 'f'.repeat(64) : browserKeys[i]
      )
    },
    commands,
    prior
  )

  assert.ok(hits.has('@asyra/asyra-design'))
  assert.ok(hits.has(apps[0].id))
  assert.ok(!hits.has('@asyra/asyra-framework-site'))
  assert.ok(!hits.has(apps[1].id))
})

test('owner preflight runs affected browser work and prerequisites without lint, unit tests or broad fallback', () => {
  const { plan, commands } = preview([
    pen,
    'sdk/design/package.json',
    discovery
  ])

  assert.ok(commands.some((c) => c.id === 'e2e-functional'))
  assert.ok(
    commands.some(
      (c) => c.env.ARTIFACT_APPS === JSON.stringify(['asyra-design'])
    )
  )
  assert.ok(commands.some((c) => c.args.includes(discovery)))
  assert.ok(commands.some((c) => c.id === '@asyra/design'))
  assert.ok(!commands.some((c) => c.evidence.type === 'shared'))
  for (const entry of plan.workspaceMatrix) {
    assert.equal(entry.lintSelection.mode, 'not-selected')
    if (!isConsumer(entry)) {
      assert.equal(entry.testSelection.mode, 'not-selected')
    }
  }

  assert.deepEqual(preview(['README.md']).commands, [])
  assert.throws(
    () => selectLocalValidation({ inputs: plan.inputs, full: true, e2e: true }),
    /full/
  )
})
test('owners with dedicated schedules have a bounded local smoke and select an edited weekly proof exactly', () => {
  const entries = Object.entries(testCadence.browser).filter(
    ([, s]) => s.change === 'scheduled'
  )
  const files = entries.map(([dir, s]) => dir + '/' + s.weekly[0])
  const { plan, commands } = preview(files)
  const bim = commands.find((c) => c.id === 'e2e-bim-browser')

  assert.equal(bim.evidence.directory, 'apps/asyra-bim')
  assert.deepEqual(
    bim.evidence.files,
    plan.executionPlan.checks.e2e.bimBrowser.files
  )
  const smoke = preview(entries.map(([dir]) => dir + '/src/index.ts')).plan

  for (const [dir, s] of entries) {
    const inputs = (p) =>
      s.runner === 'bim'
        ? p.executionPlan.checks.e2e.bimBrowser.files
        : p.workspaceMatrix.find((w) => w.directory === dir).e2eSelection.inputs

    assert.deepEqual(inputs(plan), [dir + '/' + s.weekly[0]], dir)
    assert.deepEqual(inputs(smoke), [dir + '/' + s.localSmoke], dir)
    assert.ok(s.daily.includes(s.localSmoke))
  }

  for (const entry of plan.workspaceMatrix) {
    const identity = { repository: 'local' }
    const evidence = { ...plan, version: 2, identity }

    resolveWorkspaceEvidence(
      entry,
      evidence,
      identity,
      plan.relationshipMapDigest
    )
  }
})
test('the inventory distinguishes owner checks from PR eligibility and rejects unclassified SDK consumers', () => {
  const inventory = new Map(testInventory().map((r) => [r.file, r]))

  for (const file of [
    ...browserFiles,
    discovery,
    'fixtures/canvas/__tests__/consumer.test.mjs',
    'scripts/__tests__/production-artifacts.browser.test.mjs'
  ]) {
    assert.equal(inventory.get(file).pullRequest, 'none', file)
  }

  const bad = structuredClone(testCadence)

  bad.browserChecks.consumerWorkspaces.pop()
  assert.throws(() => validateSchedule(bad), /browser/i)
})

test('successful browser results cannot turn a widened PR green', () => {
  for (const opts of [
    { e2eSuites: ['functional'] },
    { e2eSuites: [], productionApps: ['asyra-bim'] }
  ]) {
    const scope = makeScope({ cadence: 'change', ...opts })
    const result = assess(
      envelopes(),
      { productionArtifacts: opts.productionApps ? 'success' : 'skipped' },
      scope
    )

    assert.notEqual(result.status, 'passed')
  }
})
test('owner evidence requires every exact command on the same inputs and rejects failed or cancelled work', () => {
  const { plan, commands } = preview([pen])

  plan.inputs.identity = 'current'
  plan.browserKeys = commands.map((_, i) => String(i).padStart(64, '0'))
  const record = JSON.parse(JSON.stringify({ ...plan, commands }))
  const result = {
    authority: 'local',
    sourceVerified: true,
    status: 'passed',
    checks: commands.map(({ id, executable, args }) => ({
      id,
      status: 'passed',
      exitCode: 0,
      executable,
      args
    }))
  }

  assert.equal(
    verifyLocalBrowserResult(plan, commands, record, result),
    'passed'
  )
  for (const mutate of [
    (r) => (r.sourceVerified = false),
    (r) => (r.status = 'cancelled'),
    (r) => r.checks.pop(),
    (r) => r.checks.push(r.checks[0]),
    (r) => (r.checks[0].exitCode = 1),
    (r) => (r.checks[0].status = 'failed'),
    (r) => r.checks[0].args.push('--all')
  ]) {
    const bad = structuredClone(result)

    mutate(bad)
    assert.throws(
      () => verifyLocalBrowserResult(plan, commands, record, bad),
      /evidence/
    )
  }

  record.inputs.identity = 'previous'
  assert.equal(
    verifyLocalBrowserResult(plan, commands, record, result),
    'passed'
  )
  record.browserKeys[0] = 'f'.repeat(64)
  assert.throws(
    () => verifyLocalBrowserResult(plan, commands, record, result),
    /stale/
  )
})

test('PR planning rejects nested browser commands in source tests, lint and builds before dispatch', () => {
  for (const [task, command] of [
    ['test:ci', 'yarn test:e2e:collaboration'],
    ['test:ci', 'node __tests__/playwright-discovery.mjs'],
    [
      'test:ci',
      'node --test test-data/knowledge-evaluation/__tests__/capture-browser.test.mjs'
    ],
    ['test:ci', 'node --test test-data/ai-drawing/__tests__/*.test.mjs'],
    ['build', 'npm run missing-task'],
    ['test:ci', 'npm run nested-browser'],
    ['test:ci', 'turbo run test:ci'],
    ['test:ci', 'yarn test:workspaces:ci'],
    ['lint', 'node ../../scripts/local-validation.mjs --e2e --run'],
    ['test:ci', 'vitest run || true'],
    ['test:ci', 'node --test __tests__/playwright-config.test.mjs'],
    ['test:ci', 'npm run test:manual:recorded-bootstrap'],
    ['test:ci', 'npm run injected-harness'],
    ['build', 'vitest run server/__tests__/*.test.ts'],
    ['lint', 'yarn workspace @asyra/asyra-framework-site test:artwork:local'],
    [
      'build',
      'yarn workspace @asyra/ai-agent-runtime vitest run --mode native'
    ],
    ['test:ci', 'yarn workspace @asyra/design test:ci'],
    ['build', 'node ../../scripts/production-artifact-verification.mjs test'],
    ['build', 'yarn playwright test'],
    ['lint', 'yarn playwright test'],
    ['build', 'bash ../../scripts/run-e2e.sh'],
    ['test:ci', 'node --test ../../fixtures/canvas/__tests__/consumer.test.mjs']
  ]) {
    const owners = structuredClone(manifests)
    const app = owners.get('@asyra/asyra-design')
    const key = task === 'build' ? app.buildTask : task

    if (task === 'lint') {
      app.lintTask = 'lint'
    }

    app.manifest.scripts[key] = 'yarn nested-evidence'
    app.manifest.scripts['nested-evidence'] = 'npm run nested-browser'
    app.manifest.scripts['nested-browser'] = command
    app.manifest.scripts['injected-harness'] =
      app.manifest.scripts['test:server-response-harness'] +
      ' test-data/ai-drawing/__tests__/action-batch-interceptor.test.ts'
    const result = classifyChanges(
      [design + '/package.json'],
      owners,
      manifests
    )

    assert.match(result.unknownPaths.join(' '), /browser/i, command)
    assert.deepEqual(workflowScheduling(result).workspaceMatrix, [])
  }
})

test('a transitive build cannot route a PR into browser tests through a prerequisite alias', () => {
  const owners = structuredClone(manifests)
  const dependency = owners.get('@asyra/core')

  dependency.manifest.scripts[dependency.buildTask] = 'yarn nested-test'
  dependency.manifest.scripts['nested-test'] = 'yarn playwright test'
  const result = classifyChanges(
    [design + '/__tests__/test-entrypoints.test.mjs'],
    owners,
    owners
  )

  assert.match(result.unknownPaths.join(' '), /browser/i)
  const schedule = workflowScheduling(result)

  assert.deepEqual(schedule.workspaceMatrix, [])
  assert.deepEqual(schedule.workspaceBuilds, [])
})

test('direct changes run exact source tests and never substitute a fixed list or discovery', () => {
  for (const file of [
    design + '/__tests__/conversation-contract-docs.test.mjs',
    design + '/scripts/__tests__/native-client-admission.test.mjs',
    design + '/server/__tests__/local-knowledge.test.ts',
    design +
      '/test-data/knowledge-evaluation/__tests__/native-provider-proxy.test.mjs',
    'apps/asyra-sim/scripts/__tests__/consumer-isolation.test.mjs'
  ]) {
    const result = classify([file])

    assert.deepEqual(result.unknownPaths, [])
    const owner = result.workspaceMatrix.find((w) =>
      file.startsWith(w.directory + '/')
    )

    assert.equal(owner.testSelection.mode, 'files', file)
    assert.deepEqual(owner.testSelection.inputs, [
      file.slice(owner.directory.length + 1)
    ])
  }

  const file = design + '/__tests__/playwright-config.test.mjs'
  const source = manifests.get('@asyra/asyra-design').manifest.scripts[
    'test:local'
  ]

  assert.ok(!source.includes('playwright-config.test.mjs'))
  assert.equal(
    classify([file]).workspaceMatrix.some(
      (w) => w.testSelection.mode !== 'not-selected'
    ),
    false
  )
  assert.ok(
    preview([file]).commands.some(
      (c) => c.id === 'e2e-discovery' && c.args.includes(file)
    )
  )
})

test('direct edits to environment-only checks cannot become a full workspace run', () => {
  for (const file of [
    'apps/asyra-framework-site/__tests__/domain-rail-artwork.test.mjs',
    design +
      '/server/__tests__/native-conversation-handoff.integration.test.ts',
    design + '/server/__tests__/recorded-bootstrap.manual.test.ts',
    design + '/test-data/ai-drawing/__tests__/remote-recording.test.mjs',
    design +
      '/test-data/knowledge-evaluation/__tests__/capture-browser.test.mjs'
  ]) {
    const result = classify([file])

    assert.deepEqual(result.unknownPaths, [])
    assert.equal(
      result.workspaceMatrix.some(
        (w) => w.testSelection.mode !== 'not-selected'
      ),
      false,
      file
    )
  }
})

test('tracked repository inputs outside workspace and asset trees have owners and unknown executables stay blocked', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
    .split('\x00')
    .filter(Boolean)
  const inputs = files.filter(
    (f) => !/^((packages|apps|sdk|tools|create-app)\/|assets\/)/.test(f)
  )

  assert.deepEqual(classify(inputs).unknownPaths, [])
  assert.ok(
    classify(['docs/ai/framework/website/new-runner.mjs']).unknownPaths.length
  )
})

test('a changed source-test delegate runs its owner without SDK or production work unless a product field changes too', () => {
  const before = structuredClone(manifests)
  const prior = before.get('@asyra/asyra-design').manifest

  prior.scripts['test:local'] =
    'node --test __tests__/test-entrypoints.test.mjs'

  const run = () =>
    classifyChanges(
      [design + '/package.json'],
      manifests,
      before,
      new Map(),
      new Map(),
      undefined,
      undefined,
      { local: true, e2eOnly: true }
    )

  const independent = run().executionPlan.checks

  assert.deepEqual(independent.productionArtifacts.apps, [])
  assert.deepEqual(independent.e2e.selected, [])
  assert.ok(
    independent.workspaces.every((w) => w.tests.mode === 'not-selected')
  )
  const pr = classifyChanges([design + '/package.json'], manifests, before)

  assert.equal(
    pr.workspaceMatrix.find((w) => w.directory === design).testSelection.runner
      .command,
    'suites'
  )
  prior.dependencies = { ...prior.dependencies, changed: '1.0.0' }
  assert.ok(
    run().executionPlan.checks.productionArtifacts.apps.includes('asyra-design')
  )
})

test('direct Vitest execution requires a real result per file and isolates output from diagnostics', async () => {
  const { runDirectTests } = await import('../ci/direct-tests.mjs')
  const { validDirectSelection } = await import('../ci/direct-tests.cjs')
  const files = ['server/__tests__/local-knowledge.test.ts']
  const plan = {
    cadence: 'change',
    changedPaths: files.map((f) => design + '/' + f)
  }
  const entry = {
    directory: design,
    testSelection: {
      mode: 'files',
      runner: { command: 'direct' },
      inputs: files
    }
  }

  assert.equal(validDirectSelection(entry, plan), true)
  assert.equal(
    validDirectSelection(entry, { ...plan, changedPaths: [] }),
    false
  )
  assert.equal(
    validDirectSelection(entry, { ...plan, cadence: 'weekly' }),
    false
  )
  const report = {
    success: true,
    testResults: [
      {
        name: process.cwd() + '/' + design + '/' + files[0],
        status: 'passed',
        assertionResults: [{ status: 'passed' }]
      }
    ]
  }

  const execute = (_bin, args) => {
    const output = args.find((a) => a.startsWith('--outputFile='))

    assert.ok(output)
    fs.writeFileSync(
      output.slice('--outputFile='.length),
      JSON.stringify(report)
    )

    return '{"measurement":1}\n{"measurement":2}'
  }

  const run = () => runDirectTests(process.cwd(), design, files, execute)

  assert.deepEqual(run(), [{ file: files[0], passed: 1, skipped: 0 }])
  report.testResults[0].assertionResults.push({ status: 'failed' })
  assert.throws(run, /incomplete/)
  report.testResults[0].assertionResults.pop()
  report.testResults[0].assertionResults[0].status = 'skipped'
  assert.throws(run, /incomplete/)
  report.testResults = []
  assert.throws(run, /incomplete/)
  for (const file of [
    '../server/bad.test.ts',
    '__tests__/playwright-config.test.mjs',
    'test-data/ai-drawing/__tests__/remote-recording.test.mjs'
  ]) {
    assert.throws(
      () => runDirectTests(process.cwd(), design, [file], execute),
      /Invalid direct tests/
    )
  }
})

test('mixed edits preserve the ordinary proof and require a receipt for extra source tests', async () => {
  const { matchesTestResult } = await import('../ci/ci-script-selection.cjs')
  const file = 'server/__tests__/local-knowledge.test.ts'
  const result = classify([pen, design + '/' + file])
  const selection = result.workspaceMatrix.find(
    (w) => w.directory === design
  ).testSelection

  assert.equal(selection.mode, 'files')
  assert.equal(selection.runner.command, 'suites')
  assert.deepEqual(selection.additional, [file])
  const ordinary = {
    mode: selection.mode,
    inputs: selection.inputs,
    files: selection.runner.files
  }

  assert.equal(matchesTestResult(selection, ordinary), false)
  assert.equal(
    matchesTestResult(selection, { ...ordinary, additional: [file] }),
    true
  )
})

test('Design discovery does not depend on unrelated site or whiteboard sources', async () => {
  const { browserRoots } = await import('../ci/browser-freshness.mjs')
  const file = design + '/__tests__/playwright-config.test.mjs'
  const { commands } = preview([file])
  const command = commands.find((c) => c.id === 'e2e-discovery')

  assert.deepEqual(browserRoots(command, []), [design])
})

test('npm lifecycle hooks are included in the admission graph', () => {
  const owners = structuredClone(manifests)
  const app = owners.get('@asyra/asyra-design')

  app.manifest.scripts['posttest:contracts'] = 'yarn test:e2e'
  const result = classifyChanges([design + '/package.json'], owners, manifests)

  assert.match(result.unknownPaths.join(' '), /browser/)
  assert.deepEqual(workflowScheduling(result).workspaceMatrix, [])
})

test('ordinary local validation never gains browser work from edited paths', () => {
  for (const file of [
    pen,
    discovery,
    'apps/asyra-design/__tests__/playwright-config.test.mjs',
    'apps/asyra-framework-site/lib/content.mjs',
    'sdk/design/package.json',
    'apps/asyra-sim/e2e/__tests__/projects.spec.ts'
  ]) {
    const inputs = {
      baseRevision: head,
      headRevision: head,
      changedPaths: [file]
    }
    const plan = selectLocalValidation({ inputs })
    const checks = plan.executionPlan.checks

    assert.deepEqual(checks.e2e.selected, [], file)
    assert.deepEqual(checks.productionArtifacts.apps, [], file)
    assert.ok(
      !checks.repositoryScripts.tests?.some((f) => browserTests.has(f)),
      file
    )
    assert.ok(
      plan.workspaceMatrix.every(
        (w) =>
          w.e2eSelection.mode === 'not-selected' &&
          (!isConsumer(w) || w.testSelection.mode === 'not-selected')
      ),
      file
    )
    assert.ok(
      !localCheckCommands(plan, 'unused').some(
        (c) =>
          c.id.startsWith('e2e-') ||
          c.args.some((arg) => arg.includes('browser-workspace'))
      ),
      file
    )
  }
})

test('ordinary repository runners cannot dispatch browser discovery in any environment', async () => {
  const { repositoryTests, runTestFiles } =
    await import('../run-repository-tests.mjs')

  for (const file of browserTests) {
    for (const mode of ['all', 'hosted', 'daily', 'builds']) {
      assert.ok(!repositoryTests(mode).includes(file), mode)
    }

    let executions = 0

    assert.throws(() => runTestFiles([file], () => executions++))
    assert.equal(executions, 0)
  }

  for (const w of sdk) {
    assert.equal(w.manifest.scripts['test:ci'], undefined)
    assert.match(w.manifest.scripts['test:e2e:consumer'], /consumer\.test\.mjs/)
  }
})
test('the source worker cannot start Playwright or execute a combined browser workspace', () => {
  const source = fs.readFileSync('scripts/run-workspace-checks.mjs', 'utf8')

  assert.doesNotMatch(
    source,
    /discoverBrowserCases|verifyBrowserCases|PLAYWRIGHT_JSON_OUTPUT_FILE/
  )
  const { commands } = preview(['apps/asyra-framework-site/lib/content.mjs'])

  assert.ok(
    commands.some((c) =>
      c.args.includes('scripts/ci/run-browser-workspace.mjs')
    )
  )
})
test('repository rules require current local proof before every branch push', () => {
  for (const file of [
    'AGENTS.md',
    'docs/ai/workflows/git-commit-push-policy.md'
  ]) {
    const text = fs.readFileSync(file, 'utf8')

    assert.match(text, /before every branch push/i)
    assert.match(text, /validate:local --verify-e2e/)
  }
})

test('knowledge source checks cannot start local Chrome tests', () => {
  const scripts = manifests.get('@asyra/asyra-design').manifest.scripts
  const command = scripts['test:knowledge-evidence']
    .split(' && ')
    .map((call) => {
      assert.match(call, /^npm run test:knowledge-[a-z]+$/)
      const leaf = scripts[call.slice(8)]

      assert.match(leaf, /^(?:vitest run|node --test) /)

      return leaf
    })
    .join(' ')

  assert.ok(command.includes('assessment.test.mjs'))
  for (const file of testCadence.browserChecks.localTests) {
    assert.ok(!command.includes(file.slice(design.length + 1)), file)
  }
})

test('local browser commands cannot be dispatched by dropping the explicit flag', () => {
  const { plan } = preview([pen])

  assert.throws(
    () => localCheckCommands({ ...plan, e2eOnly: false }, 'unused'),
    /explicit/i
  )
})
test('full local source plans are valid in the source worker without scheduled browser files', () => {
  const inputs = { baseRevision: head, headRevision: head, changedPaths: [] }
  const plan = selectLocalValidation({ inputs, full: true })
  const identity = { repository: 'local' }
  const evidence = { ...plan, version: 2, identity }
  const w = plan.workspaceMatrix.find(
    (w) => w.directory === 'apps/asyra-framework-site'
  )

  assert.equal(w.e2eSelection.mode, 'not-selected')
  resolveWorkspaceEvidence(w, evidence, identity, plan.relationshipMapDigest)
})

test('Design experiment inputs stay local to their owner while selected fixture consumers still run explicitly', () => {
  const data = design + '/test-data/'
  const files = [
    'knowledge-evaluation/run-consultation.mjs',
    'knowledge-evaluation/architecture-101.json',
    'ai-drawing/taipei-101-live-contract.mjs'
  ].map((file) => data + file)
  const pr = classify(files)

  assert.deepEqual(pr.unknownPaths, [])
  assert.deepEqual(
    pr.executionPlan.checks.productionArtifacts.postMergeApps,
    []
  )
  assert.deepEqual(
    preview(files).commands.map((c) => c.id),
    []
  )
  for (const file of [
    'ai-drawing/maximum-tabby-polygon.svg',
    'knowledge-evaluation/capture-lifecycle.mjs'
  ]) {
    const { commands } = preview([...files, data + file])

    assert.ok(
      commands.some((c) => c.id.startsWith('e2e-')),
      file
    )
    assert.ok(
      !commands.some((c) => c.env.ARTIFACT_APPS || c.id === '@asyra/design')
    )
  }
})

test('script ownership follows the registered runner and its inputs across command names', async () => {
  const { workspaceCommandInputs } =
    await import('../ci/workspace-commands.mjs')
  const source = 'node --test __tests__/source.test.mjs'
  const local =
    'test-data/knowledge-evaluation/__tests__/capture-browser.test.mjs'

  const check = (owner, before, after) => {
    const entry = manifests.get(owner)
    const file = entry.directory + '/package.json'

    const view = (scripts) =>
      new Map([[owner, { ...entry, manifest: { scripts } }]])

    return workspaceCommandInputs(
      [file],
      view(before),
      view(after)
    ).commandInputs.has(file)
  }

  const before = { 'test:evidence': source + ' ' + local }
  const after = { 'test:evidence': source }

  assert.ok(check('@asyra/asyra-design', before, after))
  assert.ok(!check('@asyra/asyra-design', before, { ...after, build: source }))
  const command =
    manifests.get('@asyra/design').manifest.scripts['test:e2e:consumer']

  assert.ok(
    check(
      '@asyra/design',
      { 'test:packed': command },
      { 'test:e2e:consumer': command }
    )
  )
  assert.ok(
    !check(
      '@asyra/design',
      { 'test:packed': source },
      { 'test:e2e:consumer': command }
    )
  )
})
