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
} from '../local-validation.mjs'
import { execFileSync } from 'node:child_process'
import { resolveWorkspaceEvidence } from '../run-workspace-checks.mjs'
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
const sdk = [...manifests.values()].filter((w) => w.group === 'sdk')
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
    if (w.directory.startsWith('sdk/')) {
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

  assert.equal(
    plan.workspaceMatrix.filter((w) => w.directory.startsWith('sdk/')).length,
    sdk.length
  )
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
      plan.executionPlan.checks.repositoryScripts.mode === 'full' ||
        plan.executionPlan.checks.repositoryScripts.tests.includes(discovery)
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
    if (!entry.directory.startsWith('sdk/')) {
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
    ['test:ci', 'npm run test:knowledge-evidence'],
    ['test:ci', 'node --test test-data/ai-drawing/__tests__/*.test.mjs'],
    ['build', 'npm run missing-task'],
    ['test:ci', 'npm run nested-browser'],
    ['test:ci', 'turbo run test:ci'],
    ['test:ci', 'yarn test:workspaces:ci'],
    ['lint', 'node ../../scripts/local-validation.mjs --e2e --run'],
    ['test:ci', 'vitest run || true'],
    ['test:ci', 'node --test __tests__/playwright-config.test.mjs'],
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
    const result = classifyChanges(
      [design + '/package.json'],
      owners,
      manifests
    )

    assert.match(result.unknownPaths.join(' '), /browser/i, command)
    assert.deepEqual(workflowScheduling(result).workspaceMatrix, [])
  }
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
    design + '/server/__tests__/recorded-bootstrap.test.ts',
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
    pr.workspaceMatrix.find((w) => w.directory === design).testSelection.mode,
    'full'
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

  run()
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

  assert.equal(selection.mode, 'full')
  assert.deepEqual(selection.additional, [file])
  const ordinary = { mode: selection.mode, inputs: selection.inputs }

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

  app.manifest.scripts['posttest:local'] = 'yarn test:e2e'
  const result = classifyChanges([design + '/package.json'], owners, manifests)

  assert.match(result.unknownPaths.join(' '), /browser/)
  assert.deepEqual(workflowScheduling(result).workspaceMatrix, [])
})
