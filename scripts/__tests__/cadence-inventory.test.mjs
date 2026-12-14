import assert from 'node:assert/strict'
import test from 'node:test'
import { testCadence } from '../ci-cadence.mjs'
import { repositoryTests, runTestFiles } from '../run-repository-tests.mjs'
import fs from 'node:fs'
import { classifyChanges, readWorkspaceManifests } from '../ci-scope.mjs'
import {
  readValidationPlan,
  validationCheckCommands
} from '../validation-checks.mjs'

const manifests = readWorkspaceManifests(process.cwd())
const policy = JSON.parse(
  fs.readFileSync('scripts/ci-relationships.json', 'utf8')
)

const scope = (paths, cadence = 'change') =>
  classifyChanges(
    paths,
    manifests,
    manifests,
    new Map(),
    new Map(),
    undefined,
    undefined,
    { cadence }
  )

const profileWorkflow = '.github/workflows/fieldscope-profile.yml'
const artifactRunner = 'scripts/production-artifact-verification.mjs'
const field = 'apps/asyra-fieldscope'
const bim = 'apps/asyra-bim'
const profile =
  field + '/src/domain/__tests__/crop-models.source.profile.test.ts'

for (const [file, contract] of [
  [profileWorkflow, 'run-profile-groups'],
  [field + '/scripts/run-profile-groups.py', 'run-profile-groups'],
  [field + '/scripts/supervise-tests.py', 'supervise-tests'],
  [
    field + '/scripts/__tests__/run-profile-groups.test.mjs',
    'run-profile-groups'
  ],
  ['apps/asyra-sim/scripts/supervise-tests.py', 'supervise-tests-ci'],
  [field + '/scripts/run-e2e-ci.mjs', 'e2e-ci-groups'],
  ['apps/asyra-sim/scripts/run-e2e-ci.mjs', 'e2e-ci-groups'],
  [bim + '/scripts/browser-shards.mjs', 'ci-cadence'],
  [bim + '/scripts/modeling-cases.mjs', 'ci-cadence'],
  [bim + '/scripts/run-e2e-ci.mjs', 'ci-cadence'],
  [bim + '/playwright.ci.config.ts', 'ci-cadence'],
  [bim + '/playwright-selection.ts', 'ci-cadence'],
  ['docs/public/generated/source-map.json', 'public-source-map'],
  [artifactRunner, 'production-artifact-verification'],
  [
    'scripts/production-artifact-reporter.mjs',
    'production-artifact-verification'
  ],
  [
    'scripts/production-artifact-targets.mjs',
    'production-artifact-verification'
  ],
  [
    'scripts/__tests__/production-artifacts.browser.test.mjs',
    'production-artifact-verification'
  ],
  [
    '.github/workflows/production-artifacts.yml',
    'production-artifact-verification'
  ]
]) {
  test('contract checks without product execution for ' + file, () => {
    const result = scope([file])
    const { productionArtifacts, repositoryScripts, e2e } =
      result.executionPlan.checks

    assert.deepEqual(result.unknownPaths, [])
    assert.deepEqual(
      result.workspaceMatrix.map((w) => w.directory),
      []
    )
    assert.deepEqual(productionArtifacts.apps, [])
    assert.deepEqual(productionArtifacts.postMergeApps, [])
    assert.deepEqual(e2e.selected, [])
    assert.deepEqual(e2e.bimBrowser.files, [])
    assert.deepEqual(result.relationshipMap.fieldscopeProfileFiles, [])
    assert.equal(repositoryScripts.mode, 'files')
    assert.ok(
      repositoryScripts.tests.some((f) =>
        f.endsWith('/' + contract + '.test.mjs')
      )
    )
    const commands = validationCheckCommands(
      readValidationPlan(result),
      'unused',
      process.cwd(),
      {}
    )

    assert.deepEqual(
      commands.map((c) => c.id),
      ['shared']
    )
  })
}

test('mixed workflow and product inputs preserve only the real product selections', () => {
  const product = [
    bim + '/src/domain/tools.ts',
    field + '/src/ui/configuration-editor.tsx'
  ]
  const expected = scope(product)
  const mixed = scope([
    ...product,
    profileWorkflow,
    artifactRunner,
    field + '/scripts/supervise-tests.py',
    bim + '/scripts/browser-shards.mjs'
  ])

  assert.deepEqual(mixed.unknownPaths, [])
  assert.deepEqual(mixed.workspaceMatrix, expected.workspaceMatrix)
  assert.deepEqual(mixed.executionPlan.checks.productionArtifacts.apps, [
    'asyra-bim'
  ])
  assert.equal(mixed.executionPlan.checks.productionArtifacts.bim, 'smoke')
  assert.deepEqual(mixed.relationshipMap.fieldscopeProfileFiles, [])
})

test('change profiles require direct file edits and cannot widen through source impact', () => {
  const inputs = [field + '/src/domain/crop-models.ts']
  const ordinary = scope(inputs)
  const edited = scope([...inputs, profile, profileWorkflow])

  assert.deepEqual(ordinary.relationshipMap.fieldscopeProfileFiles, [])
  assert.deepEqual(edited.relationshipMap.fieldscopeProfileFiles, [
    profile.slice(field.length + 1)
  ])
  assert.deepEqual(
    edited.relationshipMap.fieldscopeProfileGroups.source,
    edited.relationshipMap.fieldscopeProfileFiles
  )
  assert.ok(ordinary.workspaceMatrix[0].testSelection.inputs.length)
  assert.deepEqual(
    edited.workspaceMatrix[0].testSelection,
    ordinary.workspaceMatrix[0].testSelection
  )
})

test('the scheduled artifact and performance inventories remain complete', () => {
  for (const cadence of ['daily', 'weekly', 'full', 'release']) {
    const result = scope([], cadence)
    const { productionArtifacts } = result.executionPlan.checks

    assert.deepEqual(result.unknownPaths, [])
    const { daily, weekly } = testCadence.production
    const targets = cadence === 'daily' ? daily : [...daily, ...weekly]

    assert.deepEqual([...productionArtifacts.apps].sort(), [...targets].sort())
    assert.deepEqual(productionArtifacts.postMergeApps, [])
    assert.equal(productionArtifacts.bim, 'landmarks')
    assert.ok(result.relationshipMap.fieldscopeProfileGroups.source.length)
    assert.deepEqual(
      Object.values(result.relationshipMap.fieldscopeProfileGroups)
        .flat()
        .sort(),
      result.relationshipMap.fieldscopeProfileFiles
    )
    if (cadence === 'daily') {
      assert.deepEqual(result.relationshipMap.fieldscopeProfileGroups.heavy, [])
    }
  }
})

test('scheduled browser owners keep dedicated hardware and lab proofs out of ordinary runners', () => {
  for (const directory of [
    'apps/asyra-office',
    'apps/asyra-quake',
    'apps/asyra-relief'
  ]) {
    const entry = (cadence) =>
      scope([], cadence).workspaceMatrix.find((w) => w.directory === directory)

    const daily = entry('daily')
    const weekly = entry('weekly')

    assert.equal(daily.e2eTask, 'test:e2e:ci', directory)
    assert.equal(daily.e2eSelection.mode, 'related')
    assert.equal(weekly.e2eSelection.mode, 'related')
    assert.ok(daily.e2eSelection.inputs.length)
    assert.ok(
      weekly.e2eSelection.inputs.length > daily.e2eSelection.inputs.length
    )
    assert.ok(
      daily.e2eSelection.inputs.every((f) =>
        weekly.e2eSelection.inputs.includes(f)
      )
    )
    assert.ok(
      weekly.e2eSelection.inputs.every(
        (f) =>
          !/(?:performance|work-room|structure-hardware|render-workload)\.spec/.test(
            f
          )
      )
    )
    const change = scope([weekly.e2eSelection.inputs[0]])

    assert.deepEqual(change.unknownPaths, [])
    assert.equal(change.workspaceMatrix[0].e2eSelection.mode, 'not-selected')
    assert.equal(
      testCadence.browser[directory].daily.length,
      daily.e2eSelection.inputs.length
    )
  }
})

test('isolated developer test commands select the command contract and preserve mixed impacts', () => {
  const owner = manifests.get('@asyra/core')
  const prior = structuredClone(owner)
  const base = new Map(manifests)
  const path = owner.directory + '/package.json'

  prior.manifest.scripts.test = 'vitest --watch'
  base.set(owner.name, prior)
  const result = classifyChanges([path], manifests, base)

  assert.deepEqual(result.workspaceMatrix, [])
  assert.deepEqual(result.unknownPaths, [])
  assert.ok(
    result.executionPlan.checks.repositoryScripts.tests.includes(
      'scripts/__tests__/workspace-automation.test.mjs'
    )
  )
  assert.deepEqual(result.executionPlan.checks.productionArtifacts.apps, [])
  assert.deepEqual(
    result.executionPlan.checks.productionArtifacts.postMergeApps,
    []
  )

  prior.manifest.scripts['test:ci'] = 'vitest run --changed'
  assert.ok(classifyChanges([path], manifests, base).workspaceMatrix.length)
})

test('a scheduled command edit is not a product manifest or build graph change', () => {
  const owner = [...manifests.values()].find(
    (w) => w.directory === 'apps/asyra-office'
  )
  const base = new Map(manifests)
  const prior = structuredClone(owner)
  const path = owner.directory + '/package.json'

  delete prior.manifest.scripts['test:e2e:ci']
  base.set(owner.name, prior)
  const result = classifyChanges([path], manifests, base)

  assert.deepEqual(result.unknownPaths, [])
  assert.equal(result.workspaceMatrix.length, 0)
  assert.deepEqual(result.executionPlan.checks.repositoryScripts.tests, [
    'scripts/__tests__/cadence-inventory.test.mjs'
  ])
  for (const guard of ['turboValidation', 'dependencyValidation']) {
    assert.equal(result.executionPlan.checks[guard].mode, 'not-selected')
  }

  prior.manifest.scripts.build = 'different build'
  const mixed = classifyChanges([path], manifests, base)

  assert.equal(mixed.workspaceMatrix.length, 1)
  assert.equal(mixed.executionPlan.checks.turboValidation.mode, 'full')
})

test('browser schedules reject omissions, duplication, manual work and widening even with a valid digest', async () => {
  const { validSelection } = await import('../ci/browser-policy.cjs')

  for (const dir of ['apps/asyra-bim', 'apps/unknown']) {
    assert.equal(
      validSelection('related', [dir + '/e2e/run.spec.ts'], 'change', dir),
      false
    )
  }

  for (const [dir, groups] of Object.entries(testCadence.browser)) {
    if (groups.change !== 'scheduled' || groups.runner !== 'workspace') {
      continue
    }

    const files = groups.daily.map((f) => dir + '/' + f).sort()

    assert.ok(validSelection('related', files, 'daily', dir))
    assert.ok(!validSelection('related', files, 'change', dir))
    assert.ok(!validSelection('full', [], 'weekly', dir))
    assert.ok(!validSelection('not-selected', [], 'daily', dir))
    for (const wrong of [
      files.slice(1),
      [...files, files[0]],
      [...files, dir + '/' + groups.hardware[0]]
    ]) {
      assert.ok(!validSelection('related', wrong, 'daily', dir))
    }
  }
})

test('browser coverage checks all App inventories and rejects unknown, duplicate and missing proofs', async () => {
  const { browserInventory } = await import('../ci/cadence-inventory.mjs')
  const inventory = browserInventory()

  assert.ok(inventory.length > 250)
  const dir = 'apps/asyra-office'
  const schedule = testCadence.browser[dir]

  for (const daily of [
    schedule.daily.slice(1),
    [...schedule.daily, schedule.weekly[0]],
    [...schedule.daily, 'e2e/absent.spec.ts']
  ]) {
    const candidate = structuredClone(testCadence)

    candidate.browser[dir].daily = daily
    assert.throws(() => browserInventory(candidate), /browser inventory/i)
  }

  const missing = structuredClone(testCadence)

  missing.browser['apps/asyra-fieldscope'].daily.pop()
  assert.throws(() => browserInventory(missing), /browser inventory/i)
})

test('the repository inventory distinguishes scheduled work from release, manual and excluded tests', async () => {
  const { testInventory } = await import('../ci/cadence-inventory.mjs')
  const records = testInventory()
  const assigned = new Map(records.map(({ file, cadence }) => [file, cadence]))

  assert.equal(records.length, assigned.size)
  const change = new Map(records.map((entry) => [entry.file, entry.change]))

  assert.equal(change.get(profile), 'edited')
  assert.equal(change.get(bim + '/e2e/move-completion.spec.ts'), 'scheduled')
  assert.equal(change.get(field + '/e2e/camera-touch.spec.ts'), 'companion')
  assert.equal(change.get(bim + '/e2e/creation-recording.spec.ts'), 'none')
  for (const file of [
    ...policy.registeredScriptTests,
    ...testCadence.repository.release,
    ...testCadence.repository.ownerOnly
  ]) {
    assert.ok(assigned.has(file), file)
  }

  assert.equal(assigned.get(bim + '/e2e/move-completion.spec.ts'), 'daily')
  assert.equal(
    assigned.get(bim + '/e2e/renderer-detail-work.spec.ts'),
    'weekly'
  )
  assert.equal(assigned.get(bim + '/e2e/creation-recording.spec.ts'), 'manual')
  assert.equal(assigned.get(bim + '/e2e/drag-preview.spec.ts'), 'hardware')
  assert.equal(assigned.get(profile), 'daily')
  assert.equal(
    assigned.get('scripts/__tests__/packed-editor-apps.test.mjs'),
    'release'
  )
  assert.equal(
    assigned.get('scripts/__tests__/plan-flow-documents.test.mjs'),
    'excluded'
  )
})

test('BIM CI never interprets empty input as the combined daily and weekly suite', async () => {
  const { browserInvocations } =
    await import('../../apps/asyra-bim/scripts/run-e2e-ci.mjs')

  assert.throws(() => browserInvocations([]), /Empty/)
})

test('daily runs exclude serial workspace build regressions and do not run naming twice', () => {
  const { repositoryScripts } = scope([], 'daily').executionPlan.checks

  assert.equal(repositoryScripts.mode, 'files')
  const reserved = [
    ...policy.repositoryScriptGroups.buildExecution.tests,
    ...policy.repositoryScriptGroups.fieldscopeSupervisor.tests,
    ...policy.repositoryScriptGroups.simSupervisor.tests,
    ...policy.namingTests
  ]

  assert.deepEqual(
    repositoryScripts.tests,
    policy.registeredScriptTests
      .filter((file) => !reserved.includes(file))
      .sort()
  )
  assert.equal(
    scope([], 'weekly').executionPlan.checks.repositoryScripts.mode,
    'full'
  )
})

test('standalone and hosted commands share one test registry and isolate the dependency scan', () => {
  const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8'))

  assert.equal(
    scripts['test:scripts'],
    'node scripts/run-repository-tests.mjs all'
  )
  assert.equal(
    scripts['test:workspace-builds'],
    'node scripts/run-repository-tests.mjs builds'
  )
  const command = validationCheckCommands(
    readValidationPlan(scope([], 'daily')),
    'unused',
    process.cwd(),
    {}
  ).find((c) => c.id === 'dependencies')

  assert.deepEqual(command.args, ['deps:validate'])
})

test('all workflow-only changes stay outside product jobs on PRs', () => {
  for (const file of fs
    .readdirSync('.github/workflows')
    .filter((f) => /\.ya?ml$/.test(f))) {
    const result = scope(['.github/workflows/' + file])
    const { e2e, productionArtifacts, repositoryScripts } =
      result.executionPlan.checks

    assert.deepEqual(result.unknownPaths, [], file)
    assert.equal(repositoryScripts.mode, 'files', file)
    assert.deepEqual(result.workspaceMatrix, [], file)
    assert.deepEqual(e2e.selected, [], file)
    assert.deepEqual(productionArtifacts.apps, [], file)
    assert.deepEqual(result.relationshipMap.fieldscopeProfileFiles, [], file)
  }
})

test('BIM verification scripts and local Sim orchestration do not act as product sources', () => {
  for (const file of [
    'build-performance',
    'verify-app',
    'verify-creation',
    'verify-geometry',
    'sim'
  ]) {
    const result = scope([
      file === 'sim'
        ? 'apps/asyra-sim/scripts/run-e2e.mjs'
        : bim + '/scripts/' + file + '.mjs'
    ])

    assert.deepEqual(
      result.workspaceMatrix.map((w) => w.directory),
      [],
      file
    )
    assert.deepEqual(result.executionPlan.checks.productionArtifacts.apps, [])
    assert.equal(result.executionPlan.checks.repositoryScripts.mode, 'files')
  }
})

test('the script runner passes only selected files and serializes build fixtures', () => {
  const builds = policy.repositoryScriptGroups.buildExecution.tests
  const daily = repositoryTests('daily')
  const calls = []

  const execute = (_, args) => calls.push(args)

  assert.deepEqual(repositoryTests('all'), policy.registeredScriptTests)
  assert.deepEqual(repositoryTests('builds'), builds)
  assert.deepEqual(
    repositoryTests('hosted').sort(),
    [...daily, ...builds].sort()
  )
  assert.throws(() => repositoryTests('unknown'))
  for (const files of [
    [],
    ['--test'],
    [daily[0], daily[0]],
    policy.namingTests.concat(['unknown'])
  ]) {
    assert.throws(() => runTestFiles(files, execute))
  }

  runTestFiles([daily[0], ...builds], execute)
  assert.deepEqual(calls, [
    ['--test', daily[0]],
    ['--test', '--test-concurrency=1', ...builds]
  ])
})

test('the scheduled Playwright command rejects missing or expanded inputs before spawning a browser', async () => {
  const { scheduledBrowserArgs } =
    await import('../ci/run-scheduled-browser.mjs')

  for (const [directory, groups] of Object.entries(testCadence.browser)) {
    if (groups.runner !== 'workspace' || groups.change !== 'scheduled') {
      continue
    }

    const selected = (files) =>
      files.map((file) => directory + '/' + file).sort()

    const daily = selected(groups.daily)
    const weekly = selected([...groups.daily, ...groups.weekly])

    for (const inputs of [
      [],
      [...daily, daily[0]],
      [...weekly, ...selected(groups.hardware)],
      ['--list']
    ]) {
      assert.throws(() => scheduledBrowserArgs(directory, inputs))
    }

    for (const inputs of [daily, weekly]) {
      const args = scheduledBrowserArgs(directory, inputs)

      assert.deepEqual(
        args.slice(-inputs.length),
        inputs.map((file) => file.slice(directory.length + 1))
      )
    }
  }

  assert.throws(() => scheduledBrowserArgs('apps/asyra-design', []))
})

test('the schedule rejects duplicate or unassigned owners and unknown policy values', async () => {
  const { validateSchedule } = await import('../ci/cadence-inventory.mjs')

  validateSchedule(testCadence)
  for (const mutate of [
    (s) => s.production.daily.pop(),
    (s) => s.production.weekly.push(s.production.daily[0]),
    (s) => s.profiles.daily.push('heavy'),
    (s) => (s.profiles.change = 'everything'),
    (s) => s.repository.weeklyGroups.push('missing'),
    (s) => s.repository.ownerOnly.push(s.repository.release[0]),
    (s) => s.workspaces.weekly.pop(),
    (s) => (s.browser['apps/asyra-bim'].change = 'affected'),
    (s) => (s.browser['apps/asyra-office'].weeky = [])
  ]) {
    const changed = structuredClone(testCadence)

    mutate(changed)
    assert.throws(() => validateSchedule(changed), /Invalid schedule/)
  }

  const changed = structuredClone(testCadence)

  changed.production.weekly.push(changed.production.daily.pop())
  validateSchedule(changed)
})

test('changing a schedule alone selects routing contracts without unrelated script suites', () => {
  const result = scope(['scripts/ci/test-cadence.json'])
  const { repositoryScripts, productionArtifacts } = result.executionPlan.checks

  assert.equal(result.unknownPaths.length, 0)
  assert.deepEqual(result.workspaceMatrix, [])
  assert.deepEqual(productionArtifacts.apps, [])
  assert.ok(
    repositoryScripts.tests.includes(
      'scripts/__tests__/cadence-inventory.test.mjs'
    )
  )
  assert.doesNotMatch(
    repositoryScripts.tests.join(' '),
    /changeset|agent-evals|workspace-build|deps-validate/
  )
})

test('Sim supervised heavy proofs stay out of broad change and daily commands but retain explicit coverage', () => {
  const dir = 'apps/asyra-sim'
  const heavy =
    'src/analysis/methods/__tests__/fresh-witness-source-work.test.ts'

  const selection = (paths, cadence = 'change') =>
    scope(paths, cadence).workspaceMatrix.find((w) => w.directory === dir)
      .testSelection

  const edited = selection([dir + '/' + heavy])

  assert.deepEqual(edited.inputs, [heavy])
  for (const plan of [
    selection([dir + '/vite.config.ts']),
    selection([], 'daily')
  ]) {
    assert.equal(plan.mode, 'files')
    assert.ok(plan.inputs.length)
    assert.equal(plan.runner.argumentStyle, 'positional')
    assert.ok(!plan.inputs.includes(heavy))
  }

  assert.equal(selection([], 'weekly').mode, 'full')
})

test('supervised schedules match the Python phase owner and reject any wider receipt', async () => {
  const { validSupervisedSelection } =
    await import('../ci/supervised-policy.cjs')
  const { execFileSync } = await import('node:child_process')
  const directory = 'apps/asyra-sim'
  const groups = testCadence.supervised[directory]
  const files = JSON.parse(
    execFileSync(
      'python3',
      [
        '-B',
        '-c',
        "import json, runpy, sys; print(json.dumps([row[1] for row in runpy.run_path(sys.argv[1])['HEAVY_CASES']]))",
        directory + '/scripts/supervise-tests.py'
      ],
      { encoding: 'utf8' }
    )
  )

  assert.deepEqual([...groups.weekly, ...groups.daily].sort(), files.sort())

  const entry = (mode, inputs) => ({
    directory,
    testSelection: { mode, inputs }
  })

  for (const cadence of ['change', 'daily']) {
    for (const selection of [
      entry('full', []),
      entry('files', []),
      entry('files', groups.weekly)
    ]) {
      assert.equal(validSupervisedSelection(selection, { cadence }), false)
    }
  }

  assert.equal(
    validSupervisedSelection(entry('files', [files[0]]), {
      cadence: 'change',
      changedPaths: [directory + '/' + files[0]]
    }),
    true
  )
})

test('workspace supervisor fixtures are selected once even on mixed changes', () => {
  const supervisor = field + '/scripts/supervise-tests.py'
  const fixture = policy.repositoryScriptGroups.fieldscopeSupervisor.tests[0]

  for (const [paths, expected] of [
    [[supervisor], true],
    [[supervisor, profile], true],
    [[supervisor, field + '/src/domain/crop-models.ts'], false]
  ]) {
    const result = scope(paths)
    const shared = result.executionPlan.checks.repositoryScripts

    assert.equal(shared.tests?.includes(fixture) ?? false, expected)
    if (!expected) {
      assert.equal(result.workspaceMatrix[0].testSelection.mode, 'files')
    }
  }

  for (const cadence of ['daily', 'weekly']) {
    const matrix = scope([], cadence).workspaceMatrix

    for (const dir of [field, 'apps/asyra-sim']) {
      const entry = matrix.find((w) => w.directory === dir)
      const scripts = [...manifests.values()].find((w) => w.directory === dir)
        .manifest.scripts
      const command =
        scripts[entry.testSelection.runner?.command ?? entry.testTask]

      for (const file of policy.registeredScriptTests.filter((f) =>
        f.startsWith(dir + '/scripts/__tests__/supervise-')
      )) {
        assert.ok(command.split(/\s+/).includes(file.slice(dir.length + 1)))
        assert.ok(!repositoryTests('hosted').includes(file))
        assert.ok(!repositoryTests('daily').includes(file))
      }
    }
  }
})

test('manual Design specs stay classified on direct edits without scheduling functional or shared suites', () => {
  const owner = 'apps/asyra-design'

  for (const file of testCadence.browser[owner].manual) {
    const result = scope([owner + '/' + file])
    const checks = result.executionPlan.checks

    assert.deepEqual(result.unknownPaths, [], file)
    assert.deepEqual(checks.e2e.selected, [], file)
    assert.equal(checks.repositoryScripts.mode, 'files', file)
    assert.ok(
      checks.e2e.decisions.some((d) => d.reason === 'explicit-environment'),
      file
    )
  }
})

test('all scheduled workspace and Design browser runs require concrete file selections', async () => {
  const { validSelection } = await import('../ci/browser-policy.cjs')
  const { browserInventory } = await import('../ci/cadence-inventory.mjs')
  const inventory = browserInventory()

  for (const cadence of ['daily', 'weekly', 'full', 'release']) {
    const result = scope([], cadence)
    const allowed = inventory.filter(
      (e) =>
        e.cadence === 'daily' || (cadence !== 'daily' && e.cadence === 'weekly')
    )

    for (const entry of result.workspaceMatrix.filter(
      (w) => w.e2eTask && w.directory !== bim
    )) {
      const { directory, e2eSelection: selection } = entry
      const files = allowed
        .filter((e) => e.file.startsWith(directory + '/'))
        .map((e) => e.file)
        .sort()

      assert.ok(files.length, directory)
      assert.equal(selection.mode, 'related', directory)
      assert.deepEqual(selection.inputs, files, directory)
      assert.equal(validSelection('full', [], cadence, directory), false)
      assert.equal(
        validSelection('related', files.slice(1), cadence, directory),
        false
      )
      assert.ok(validSelection('related', files, cadence, directory))
    }

    const design = result.executionPlan.checks.e2e

    assert.equal(design.functionalMode, 'related')
    assert.deepEqual(
      design.functionalFiles,
      allowed
        .filter((e) => e.owner === 'Design functional')
        .map((e) => e.file.slice('apps/asyra-design/'.length))
        .sort()
    )
    assert.equal(validSelection('full', [], cadence), false)
  }
})

test('CI shell entry changes never schedule product suites, even when mixed with source changes', () => {
  const wrappers = [
    'scripts/run-e2e.sh',
    'scripts/run-collaboration-e2e.sh',
    'scripts/ci/design-browser.mjs'
  ]

  for (const suite of policy.e2eSuites) {
    assert.ok(!suite.supportInputs.some((file) => wrappers.includes(file)))
  }

  for (const files of [[], [field + '/src/domain/crop-models.ts']]) {
    const expected = scope(files)
    const mixed = scope([...files, ...wrappers])

    assert.deepEqual(mixed.unknownPaths, [])
    assert.deepEqual(
      mixed.executionPlan.checks.e2e.selected,
      expected.executionPlan.checks.e2e.selected
    )
    assert.deepEqual(mixed.workspaceMatrix, expected.workspaceMatrix)
    assert.equal(mixed.executionPlan.checks.repositoryScripts.mode, 'files')
  }
})

test('the root checks cannot bypass scoped artifact, workspace or dependency runners', () => {
  const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8'))

  for (const mode of ['build', 'test']) {
    assert.equal(
      scripts[mode + ':production-artifacts'],
      'node scripts/production-artifact-verification.mjs ' + mode
    )
  }

  assert.equal(scripts['deps:validate'], 'node scripts/deps-validate.js')
  assert.equal(
    scripts['deps:validate:verbose'],
    scripts['deps:validate'] + ' --verbose'
  )
  assert.equal(scripts['deps:scan'], undefined)
  for (const mode of ['ci', 'local']) {
    const command = scripts['test:workspaces:' + mode]

    assert.match(
      command,
      /^yarn lint:naming && yarn test:scripts:ci && turbo run test:/
    )
    assert.doesNotMatch(command, /yarn test:scripts\s/)
  }

  for (const cadence of ['change', 'daily', 'weekly']) {
    const { repositoryScripts } = scope(['scripts/ci-scope.mjs'], cadence)
      .executionPlan.checks

    assert.equal(repositoryScripts.command, 'test:scripts:ci')
  }
})
