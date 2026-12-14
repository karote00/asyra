import assert from 'node:assert/strict'
import test from 'node:test'
import { readWorkspaceManifests, classifyChanges } from '../ci-scope.mjs'
import { verifyBrowserFiles } from '../ci-cadence.mjs'
import { readValidationPlan } from '../validation-checks.mjs'

const owners = readWorkspaceManifests(process.cwd())
const sim = 'apps/asyra-sim'
const bim = 'apps/asyra-bim'
const design = 'apps/asyra-design'
const field = 'apps/asyra-fieldscope'

const browser = (result, directory) =>
  result.workspaceMatrix.find((w) => w.directory === directory).e2eSelection

const select = (paths, options = {}) =>
  classifyChanges(
    paths,
    owners,
    owners,
    new Map(),
    new Map(),
    undefined,
    undefined,
    { local: true, ...options }
  )

test('Preset exports, shared Core and Design AI edits keep targeted proofs without unrelated experiments (439)', () => {
  const result = select([
    'packages/core/src/core.ts',
    'packages/core/src/index.ts',
    'packages/preset/package.json',
    'packages/preset/src/batch-actions.ts',
    design + '/src/ai/runtime-input.ts',
    design + '/__tests__/framework-runtime-boundary.test.mjs',
    'docs/public/generated/api-index.json'
  ])

  assert.deepEqual(result.unknownPaths, [])
  assert.ok(
    result.workspaceMatrix.some((w) => w.directory === sim && w.buildTask)
  )
  assert.equal(browser(result, sim).mode, 'related')
  assert.deepEqual(browser(result, sim).inputs, [
    sim + '/src/storage/__tests__/runtime.browser.spec.ts'
  ])
  assert.equal(browser(result, bim).mode, 'not-selected')
  assert.deepEqual(result.executionPlan.checks.e2e.bimLandmarks, [])
  assert.ok(!result.relationshipMap.productionApps.includes('asyra-bim'))
  const checks = result.executionPlan.checks.e2e

  assert.deepEqual(checks.selected, ['functional'])
  assert.deepEqual(checks.functionalFiles, [
    'e2e/ai-inspection-evidence.spec.ts',
    'e2e/ai-repeated-detail.spec.ts',
    'e2e/basic-api-actions.spec.ts',
    'e2e/conversation-provider-handoff.spec.ts'
  ])
  assert.deepEqual(
    readValidationPlan(result).e2eSuites[0].command.args.slice(-4),
    checks.functionalFiles
  )
})

test('drag and selection changes keep browser interaction proofs without Sim wafer cases (431)', () => {
  const result = select([
    'packages/input-system/src/input-system.ts',
    'packages/preset/src/selection/groups.ts',
    bim + '/e2e/drag-session.spec.ts'
  ])

  assert.deepEqual(result.unknownPaths, [])
  assert.equal(browser(result, bim).mode, 'not-selected')
  assert.deepEqual(result.executionPlan.checks.e2e.bimBrowser, {
    files: [],
    shards: []
  })
  assert.deepEqual(result.executionPlan.checks.e2e.bimLandmarks, [])
  const selection = browser(result, sim)

  assert.equal(selection.mode, 'related')
  assert.ok(
    selection.inputs.some((f) => f.endsWith('/viewport-navigation.spec.ts'))
  )
  assert.ok(
    !selection.inputs.some((f) =>
      /wafer|etching|lithography|analysis-cancellation/.test(f)
    )
  )
})

test('wafer work keeps direct and connected browser cases without all experiments (441)', () => {
  const result = select([
    sim + '/src/ui/pattern/wafer.tsx',
    sim + '/src/analysis/stack/window.ts',
    sim + '/e2e/__tests__/wafer-stack.spec.ts',
    sim + '/scripts/e2e-ci-groups.mjs',
    sim + '/README.md'
  ])

  assert.deepEqual(result.unknownPaths, [])
  assert.equal(browser(result, sim).mode, 'related')
  assert.ok(
    browser(result, sim).inputs.includes(
      sim + '/e2e/__tests__/wafer-process.spec.ts'
    )
  )
  assert.ok(
    browser(result, sim).inputs.includes(
      sim + '/e2e/__tests__/wafer-stack.spec.ts'
    )
  )
  assert.ok(
    !browser(result, sim).inputs.some((f) => f.includes('viewport-navigation'))
  )
})

test('Office camera and greenhouse changes keep separate consumers (438 and 436)', () => {
  const office = select(['apps/asyra-office/e2e/camera.spec.ts'])

  assert.deepEqual(office.executionPlan.checks.e2e.workspaces, [])
  assert.deepEqual(office.executionPlan.checks.e2e.selected, [])
  const greenhouse = select([
    field + '/src/domain/crop-models.ts',
    field + '/e2e/greenhouse.spec.ts'
  ])

  assert.deepEqual(greenhouse.unknownPaths, [])
  assert.equal(browser(greenhouse, field).mode, 'related')
  assert.ok(
    browser(greenhouse, field).inputs.includes(
      field + '/e2e/public-greenhouse.spec.ts'
    )
  )
  assert.ok(
    !browser(greenhouse, field).inputs.some((f) => f.includes('locale-layout'))
  )
})

test('unknown proofs and unmapped runtime inputs block planning instead of expanding or disappearing', () => {
  for (const file of [
    sim + '/e2e/__tests__/unregistered.spec.ts',
    design + '/src/new-unknown-owner.ts',
    sim + '/src/unknown-feature.ts'
  ]) {
    const result = select([file])

    assert.ok(
      result.unknownPaths.some((reason) => reason.includes(file)),
      file
    )
    assert.ok(
      !result.workspaceMatrix.some((w) => w.e2eSelection.mode === 'full')
    )
    assert.deepEqual(result.executionPlan.checks.e2e.selected, [])
  }
})

test('browser reports reject surplus, duplicate and missing files and never accept empty related filters', () => {
  const spec = (file) => ({
    file,
    tests: [{ results: [{ status: 'passed' }] }]
  })

  const report = (...files) => ({
    errors: [],
    suites: [{ specs: files.map(spec) }]
  })

  const expected = ['e2e/app.spec.ts']

  assert.throws(() =>
    verifyBrowserFiles(expected, report('app.spec.ts', 'extra.spec.ts'))
  )
  assert.throws(() => verifyBrowserFiles(expected, report('other/app.spec.ts')))
  assert.throws(() => verifyBrowserFiles([], report('app.spec.ts')))
  assert.throws(() => verifyBrowserFiles(expected, report()))
  assert.throws(() =>
    verifyBrowserFiles([...expected, ...expected], report('app.spec.ts'))
  )
})

test('changing AI runtime input selects its individual registered journeys, not every action in each file', () => {
  const plan = select([design + '/src/ai/runtime-input.ts']).executionPlan
    .checks.e2e

  assert.ok(
    !plan.functionalCases.some((c) =>
      c.title.includes('retained large document')
    )
  )
  assert.equal(plan.functionalCases.length, 15)
  assert.equal(new Set(plan.functionalCases.map((c) => c.id)).size, 15)
  assert.ok(
    plan.functionalCases.every((c) => plan.functionalFiles.includes(c.file))
  )
  const direct = select([
    design + '/src/ai/runtime-input.ts',
    design + '/e2e/basic-api-actions.spec.ts'
  ]).executionPlan.checks.e2e

  assert.ok(
    !direct.functionalCases.some(
      (c) => c.file === 'e2e/basic-api-actions.spec.ts'
    )
  )
  assert.ok(direct.functionalFiles.includes('e2e/basic-api-actions.spec.ts'))
})

test('selection validates case identity within the same file, including default Playwright projects', async () => {
  const { verifyBrowserCases } = await import('../ci/browser-evidence.mjs')

  const report = (...ids) => ({
    errors: [],
    suites: [
      {
        specs: ids.map((id) => ({
          id,
          title: id,
          file: 'crops.spec.ts',
          tests: [
            {
              projectName: '',
              expectedStatus: 'passed',
              results: [{ status: 'passed' }]
            }
          ]
        }))
      }
    ]
  })

  const keys = ['one', 'two'].map((id) =>
    JSON.stringify(['crops.spec.ts', id, id, ''])
  )

  const verify = (...ids) =>
    verifyBrowserCases(
      field,
      [field + '/e2e/crops.spec.ts'],
      keys,
      report(...ids)
    )

  assert.equal(verify('two', 'one').caseCount, 2)
  for (const invalidate of [
    (r) => delete r.errors,
    (r) => delete r.suites[0].specs[0].tests[0].expectedStatus
  ]) {
    const incomplete = report('one', 'two')

    invalidate(incomplete)
    assert.throws(() =>
      verifyBrowserCases(
        field,
        [field + '/e2e/crops.spec.ts'],
        keys,
        incomplete
      )
    )
  }

  for (const cases of [
    ['one'],
    ['one', 'two', 'three'],
    ['one', 'wrong'],
    ['one', 'one']
  ]) {
    assert.throws(() => verify(...cases))
  }
})

test('changed browser coverage may retire only deleted proofs confirmed by the base tree', () => {
  const input = field + '/e2e/retired.spec.ts'

  assert.ok(select([input]).unknownPaths.length)
  const result = select([input], { deletedPaths: [input] })

  assert.deepEqual(result.unknownPaths, [])
  assert.equal(browser(result, field).mode, 'not-selected')
  assert.ok(
    result.executionPlan.checks.e2e.decisions.some(
      (d) => d.input === input && d.reason === 'retired-proof'
    )
  )
})

test('only explicitly additive package exports are safe when matching existing consumers', async () => {
  const { packageChange } = await import('../ci/browser-routing.mjs')
  const before = { exports: { '.': './index.js' } }
  const added = { exports: { ...before.exports, './batch': './batch.js' } }

  const conditional = {
    exports: { '.': { import: './import.js', default: './fallback.js' } },
    scripts: { 'test:ci': 'unit' }
  }
  const reordered = {
    exports: { '.': { default: './fallback.js', import: './import.js' } },
    scripts: conditional.scripts
  }

  assert.equal(packageChange(conditional, reordered), 'package-boundary')
  const { workspaceCommandInputs } =
    await import('../ci/workspace-commands.mjs')

  const snapshot = (manifest) =>
    new Map([['core', { name: 'core', directory: 'packages/core', manifest }]])

  const mixed = workspaceCommandInputs(
    ['packages/core/package.json'],
    snapshot(conditional),
    snapshot({ ...reordered, scripts: { 'test:ci': 'different' } })
  )

  assert.equal(mixed.commandInputs.size, 0)
  assert.equal(packageChange(before, added), 'additive-exports')
  assert.equal(packageChange(added, before), 'package-boundary')
  const wildcard = { exports: { './*': './src/*.js' } }

  assert.equal(
    packageChange(wildcard, {
      exports: { ...wildcard.exports, './batch': './new.js' }
    }),
    'package-boundary'
  )
})

test('unrelated package consumers defer production integration to main while direct producers remain required', () => {
  const checks = select([
    'packages/core/src/core.ts',
    design + '/src/ai/runtime-input.ts'
  ]).executionPlan.checks

  assert.deepEqual(checks.productionArtifacts.apps, ['asyra-design'])
  assert.ok(checks.productionArtifacts.postMergeApps.includes('asyra-bim'))
  assert.ok(!checks.productionArtifacts.postMergeApps.includes('asyra-design'))
  assert.deepEqual(
    select(['README.md']).executionPlan.checks.productionArtifacts
      .postMergeApps,
    []
  )
  assert.deepEqual(
    select([], { cadence: 'daily' }).executionPlan.checks.productionArtifacts
      .postMergeApps,
    []
  )
})

test('a skipped journey beside a passing sibling cannot prove the selected cases', async () => {
  const { verifyBrowserCases } = await import('../ci/browser-evidence.mjs')
  const cases = ['first', 'second'].map((id) => ({
    file: 'crops.spec.ts',
    id,
    title: id,
    tests: [
      {
        projectName: '',
        expectedStatus: 'passed',
        results: [{ status: id === 'first' ? 'passed' : 'skipped' }]
      }
    ]
  }))
  const keys = cases.map((c) => JSON.stringify([c.file, c.id, c.title, '']))

  assert.throws(
    () =>
      verifyBrowserCases(field, [field + '/e2e/crops.spec.ts'], keys, {
        errors: [],
        suites: [{ specs: cases }]
      }),
    /pass/
  )
})

test('FieldScope desktop GPU proofs retain an executable software-renderer companion', () => {
  const result = select([
    field + '/e2e/crops.spec.ts',
    field + '/e2e/camera-flight.spec.ts'
  ])

  assert.deepEqual(browser(result, field).inputs, [
    field + '/e2e/panels.spec.ts',
    field + '/e2e/public-greenhouse.spec.ts'
  ])
  assert.equal(
    result.executionPlan.checks.e2e.decisions.filter(
      (d) => d.reason === 'desktop-gpu'
    ).length,
    2
  )
})

test('generated reference metadata and wafer edits do not pull in the public link crawl or unrelated solvers', () => {
  const site = 'apps/asyra-framework-site'
  const result = select([
    'docs/public/generated/api-index.json',
    sim + '/src/analysis/stack/window.ts',
    sim + '/src/ui/pattern/wafer.tsx'
  ])

  assert.deepEqual(result.unknownPaths, [])
  assert.equal(browser(result, site).mode, 'not-selected')
  assert.deepEqual(
    browser(result, sim).inputs,
    [
      'e2e/__tests__/pattern-studio.spec.ts',
      'e2e/__tests__/wafer-process.spec.ts',
      'e2e/__tests__/wafer-stack.spec.ts',
      'src/analysis/__tests__/pattern-worker.browser.spec.ts'
    ].map((file) => sim + '/' + file)
  )
})

test('shared test factories keep the Playwright entry file as the owner', () => {
  const file =
    'src/analysis/methods/__tests__/representative-resource-candidate-1.browser.spec.ts'
  const helper =
    'src/analysis/methods/__tests__/representative-resource.browser-test.ts'
  const report = {
    errors: [],
    suites: [
      {
        file,
        specs: [{ file: helper, tests: [{ results: [{ status: 'passed' }] }] }]
      }
    ]
  }

  assert.deepEqual(verifyBrowserFiles([sim + '/' + file], report, sim), [file])
})

test('a malformed change cannot start any browser producer, even alongside an exact selection', async () => {
  const { workflowScheduling } = await import('../ci-scope.mjs')
  const invalid = select([
    sim + '/e2e/__tests__/wafer-stack.spec.ts',
    sim + '/src/unknown-feature.ts'
  ])

  assert.ok(invalid.unknownPaths.length)
  assert.throws(() => workflowScheduling(invalid), /local/)
})

test('Design rejects unresolved or broadened change plans before starting a browser', async () => {
  const { functionalPlan } = await import('../ci/design-browser.mjs')

  assert.throws(() => functionalPlan('full', '[]', [], 'change'), /scope/)
  assert.throws(() => functionalPlan('related', '[]', [], 'change'))
  for (const cadence of ['daily', 'weekly', 'full', 'release']) {
    assert.throws(() => functionalPlan('full', '[]', [], cadence))
  }
})

test('the policy covers every browser entry and routes only to registered proofs', async () => {
  const { execFileSync } = await import('node:child_process')
  const { readFileSync } = await import('node:fs')
  const { browserPlanner } = await import('../ci/browser-routing.mjs')
  const policy = JSON.parse(
    readFileSync('scripts/ci-relationships.json', 'utf8')
  )
  const { testCadence } = await import('../ci-cadence.mjs')
  const { routes, packageChecks, spatialConsumers, desktopGpuCompanions } =
    policy.browserCadence
  const unknownPaths = []
  const planner = browserPlanner({
    root: process.cwd(),
    policy,
    head: [],
    unknownPaths
  })

  for (const [owner, schedule] of Object.entries(testCadence.browser)) {
    if (schedule.change !== 'affected') {
      continue
    }

    const entries = planner.inventory(owner)
    const files = execFileSync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '--', owner],
      { encoding: 'utf8' }
    ).split('\n')
    const specs = files
      .map((f) => f.slice(owner.length + 1))
      .filter((file) =>
        /(^|\/)e2e\/.*\.(spec|test)\.[cm]?[jt]sx?$|\.browser\.spec\.ts$/.test(
          file
        )
      )

    assert.deepEqual([...entries].sort(), specs.sort(), owner)
    for (const cases of [
      packageChecks,
      spatialConsumers,
      ...routes.map((r) => r.proofs)
    ]) {
      for (const file of cases[owner] ?? []) {
        assert.ok(entries.has(file), owner + '/' + file)
      }
    }
  }

  for (const [source, companion] of Object.entries(desktopGpuCompanions)) {
    assert.match(
      readFileSync(field + '/' + source, 'utf8'),
      /usesCpuSoftwareRenderer/
    )
    assert.ok(planner.inventory(field).has(companion))
  }

  assert.deepEqual(unknownPaths, [])
})

test('Design reads the exact run-bound plan and rejects stale or incomplete handoffs', async () => {
  const { admittedDesignPlan } = await import('../ci/design-browser.mjs')
  const identity = {
    repository: 'example/project',
    base: 'a'.repeat(40),
    head: 'b'.repeat(40),
    integration: 'c'.repeat(40),
    run: '71',
    attempt: '1'
  }
  const evidence = {
    version: 2,
    identity,
    ...select([], { cadence: 'daily' })
  }
  const digest = evidence.relationshipMapDigest

  assert.deepEqual(
    admittedDesignPlan(evidence, identity, digest),
    evidence.executionPlan.checks.e2e
  )
  assert.throws(() =>
    admittedDesignPlan(evidence, { ...identity, run: '72' }, digest)
  )
  assert.throws(() => admittedDesignPlan(evidence, identity, '0'.repeat(64)))
  const removed = structuredClone(evidence)

  removed.relationshipMap.executionPlan.checks.e2e.functionalFiles = []
  assert.throws(() => admittedDesignPlan(removed, identity, digest))
  for (const file of ['README.md', design + '/src/unmapped-source.ts']) {
    const invalid = { version: 2, identity, ...select([file]) }

    assert.throws(() =>
      admittedDesignPlan(invalid, identity, invalid.relationshipMapDigest)
    )
  }
})

test('the CI shell rejects an absent suite or an implicit all before setup', async () => {
  const { spawnSync } = await import('node:child_process')

  for (const suite of ['', 'all']) {
    const result = spawnSync('/bin/bash', ['scripts/run-e2e.sh'], {
      encoding: 'utf8',
      env: { CI: 'true', E2E_SUITE: suite, PATH: '' }
    })

    assert.equal(result.status, 2)
    assert.match(result.stderr, /explicit CI suite/)
    assert.doesNotMatch(result.stdout, /Building project/)
  }
})

test('workspace dispatch blocks a validly hashed matrix that disagrees with the authorized file list', async () => {
  const { resolveWorkspaceEvidence } =
    await import('../run-workspace-checks.mjs')
  const { digest } = await import('../ci-scope.mjs')
  const evidence = {
    version: 2,
    identity: { run: 'local', repository: 'local' },
    ...select([field + '/e2e/panels.spec.ts'])
  }
  const entry = evidence.relationshipMap.workspaceMatrix.find(
    (w) => w.directory === field
  )

  entry.e2eSelection = {
    ...entry.e2eSelection,
    inputs: [field + '/e2e/locale-state.spec.ts']
  }
  evidence.relationshipMapDigest = digest(evidence.relationshipMap)
  assert.throws(
    () =>
      resolveWorkspaceEvidence(
        entry,
        evidence,
        evidence.identity,
        evidence.relationshipMapDigest
      ),
    /scope/
  )
})

test('Design runner changes select only actual consumers and union independent suites', () => {
  const functional = 'scripts/run-e2e.sh'
  const collaboration = 'scripts/run-collaboration-e2e.sh'
  const ordinary = design + '/playwright.config.ts'
  const multi = design + '/playwright.collaboration.config.ts'
  const all = ['collaboration', 'functional', 'render-contracts']

  for (const [inputs, expected] of [
    [[functional], []],
    [[ordinary], ['functional', 'render-contracts']],
    [
      [design + '/playwright-runtime-policy.mjs'],
      ['functional', 'render-contracts']
    ],
    [[multi], ['collaboration']],
    [[collaboration], []],
    [[functional, multi], ['collaboration']],
    [
      [collaboration, ordinary],
      ['functional', 'render-contracts']
    ],
    [[design + '/app-environment.mjs'], all]
  ]) {
    const plan = select(inputs)

    assert.deepEqual(plan.unknownPaths, [], inputs.join(', '))
    const e2e = plan.executionPlan.checks.e2e

    assert.deepEqual(e2e.selected, expected, inputs.join(', '))
    assert.deepEqual(
      e2e.functionalFiles,
      expected.includes('functional')
        ? ['e2e/app.spec.ts', 'e2e/selection.spec.ts']
        : []
    )
    assert.deepEqual(
      readValidationPlan(plan).e2eSuites.map((s) => s.id),
      expected
    )
  }
})

test('Next owns its generated type reference and removing it keeps the website entry proof', async () => {
  const { execFileSync } = await import('node:child_process')
  const dir = 'apps/asyra-framework-site'
  const file = dir + '/next-env.d.ts'
  const plan = select([file])

  assert.deepEqual(plan.unknownPaths, [])
  assert.deepEqual(browser(plan, dir).inputs, [
    dir + '/__tests__/e2e/entry-routing.spec.ts'
  ])
  assert.equal(
    execFileSync('git', ['ls-files', '--', file], { encoding: 'utf8' }),
    ''
  )
  assert.equal(
    execFileSync('git', ['check-ignore', '--no-index', file], {
      encoding: 'utf8'
    }).trim(),
    file
  )
})
