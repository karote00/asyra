import assert from 'node:assert/strict'
import test from 'node:test'
import { testCadence } from '../ci-cadence.mjs'
import { spawnSync } from 'node:child_process'
import {
  nodeTestArgs,
  repositoryTests,
  runTestFiles
} from '../run-repository-tests.mjs'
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

const scope = (paths, cadence = 'change', local = false) =>
  classifyChanges(
    paths,
    manifests,
    manifests,
    new Map(),
    new Map(),
    undefined,
    undefined,
    { cadence, local }
  )

const localScope = (paths) => scope(paths, 'change', true)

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
  ['docs/public/generated/package-reference.json', 'public-package-reference'],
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
      [
        ...(result.executionPlan.checks.lint.mode !== 'not-selected'
          ? ['lint']
          : []),
        ...(result.executionPlan.checks.naming.mode !== 'not-selected'
          ? ['naming']
          : []),
        'repository-tests'
      ]
    )
  })
}

test('local impact - mixed workflow and product inputs preserve only the real product selections', () => {
  const product = [
    bim + '/src/domain/tools.ts',
    field + '/src/ui/configuration-editor.tsx'
  ]
  const expected = localScope(product)
  const mixed = localScope([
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
  const inputs = ['sdk/fieldscope/src/domain/crop-models.ts']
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

test('local impact - test harness edits avoid product propagation without hiding changed tests or builds', () => {
  const check = (id, revise) => {
    const owner = manifests.get(id)
    const prior = structuredClone(owner)
    const base = new Map(manifests)

    revise(prior.manifest.scripts)
    base.set(owner.name, prior)

    return classifyChanges(
      [owner.directory + '/package.json'],
      manifests,
      base,
      undefined,
      undefined,
      undefined,
      undefined,
      { local: true }
    )
  }

  const withScan = (scripts) => {
    scripts['has:test'] = 'find . -type f -name "*.test.ts" | grep -q .'
    scripts['test:ci'] = 'yarn has:test && ' + scripts['test:ci']
  }

  const noReporter = (scripts) => {
    scripts['test:e2e:consumer'] = scripts['test:e2e:consumer'].replace(
      / --test-reporter(?:-destination)?=\S+/g,
      ''
    )
  }

  for (const result of [
    check('@asyra/core', withScan),
    check('@asyra/core', (s) => {
      withScan(s)
      s.test = 'vitest --watch'
    }),
    check('@asyra/design', noReporter)
  ]) {
    const checks = result.executionPlan.checks

    assert.equal(result.workspaceMatrix.length, 0)
    assert.deepEqual(checks.e2e.selected, [])
    assert.deepEqual(checks.productionArtifacts.apps, [])
    assert.deepEqual(checks.productionArtifacts.postMergeApps, [])
    assert.equal(checks.turboValidation.mode, 'not-selected')
    assert.ok(
      checks.repositoryScripts.tests.includes(
        'scripts/__tests__/workspace-automation.test.mjs'
      )
    )
  }

  const changedFilter = check('@asyra/design', (s) => {
    noReporter(s)
    s['test:e2e:consumer'] = s['test:e2e:consumer'].replace(
      'packed Design',
      'packed initial selection'
    )
  })

  assert.deepEqual(
    changedFilter.workspaceMatrix.map((w) => [
      w.directory,
      w.testSelection.mode
    ]),
    [['sdk/design', 'full']]
  )
  const guards = changedFilter.executionPlan.checks

  assert.equal(guards.turboValidation.mode, 'not-selected')
  assert.equal(guards.dependencyValidation.mode, 'not-selected')
  assert.ok(
    !guards.repositoryScripts.tests.includes(
      'scripts/__tests__/workspace-graph.test.mjs'
    )
  )
  assert.ok(
    !guards.repositoryScripts.tests.includes(
      'scripts/__tests__/workspace-map.test.mjs'
    )
  )
  assert.ok(
    guards.repositoryScripts.tests.includes(
      'scripts/__tests__/workspace-automation.test.mjs'
    )
  )

  for (const result of [
    check('@asyra/core', (s) => {
      withScan(s)
      s['test:ci'] += ' --changed'
    }),
    check('@asyra/core', (s) => {
      withScan(s)
      s['build:core'] = 'yarn other'
    }),
    check('@asyra/core', (s) => {
      withScan(s)
      s['has:test'] = 'yarn test:types'
    }),
    check('@asyra/design', (s) => {
      noReporter(s)
      s['test:e2e:consumer'] += ' other.test.mjs'
    })
  ]) {
    assert.ok(result.workspaceMatrix.length)
  }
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
    'scripts/__tests__/cadence-inventory.test.mjs',
    'scripts/__tests__/validation-inventory.test.mjs',
    'scripts/__tests__/workspace-map.test.mjs'
  ])
  for (const guard of ['turboValidation', 'dependencyValidation']) {
    assert.equal(result.executionPlan.checks[guard].mode, 'not-selected')
  }

  const starter = manifests.get('@asyra/starter-app')
  const both = structuredClone(starter)

  both.manifest.scripts.test = 'watch'
  delete both.manifest.scripts['test:e2e:ci']
  const combined = classifyChanges(
    [starter.directory + '/package.json'],
    manifests,
    new Map(manifests).set(starter.name, both)
  )

  assert.equal(combined.workspaceMatrix.length, 0)
  for (const name of ['cadence-inventory', 'workspace-automation']) {
    assert.ok(
      combined.executionPlan.checks.repositoryScripts.tests.includes(
        'scripts/__tests__/' + name + '.test.mjs'
      )
    )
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

test('Quake workbook measurement stays on dedicated hardware outside ordinary source checks', async () => {
  const { browserInventory } = await import('../ci/cadence-inventory.mjs')
  const { browserSource } = await import('../ci/source-test-policy.cjs')
  const owner = 'apps/asyra-quake'
  const config = owner + '/workbook.config.ts'
  const file = owner + '/e2e/workbook.performance.ts'
  const entry = browserInventory().find((item) => item.file === file)

  assert.equal(entry?.cadence, 'hardware')
  assert.equal(entry.pullRequest, 'none')
  assert.equal(entry.local, 'none')
  for (const input of [config, file]) {
    assert.equal(browserSource(input), true)
    const plan = scope([input])

    assert.deepEqual(plan.unknownPaths, [])
    for (const row of plan.workspaceMatrix) {
      assert.equal(row.testSelection.mode, 'not-selected')
      assert.equal(row.e2eSelection.mode, 'not-selected')
    }
  }

  for (const cadence of ['daily', 'weekly']) {
    const row = scope([], cadence).workspaceMatrix.find(
      (w) => w.directory === owner
    )

    assert.equal(row.e2eSelection.inputs.includes(file), false)
  }
})

test('the repository inventory distinguishes scheduled work from release, manual and excluded tests', async () => {
  const { testInventory } = await import('../ci/cadence-inventory.mjs')
  const records = testInventory()
  const assigned = new Map(records.map(({ file, cadence }) => [file, cadence]))

  assert.equal(records.length, assigned.size)
  const local = new Map(records.map((entry) => [entry.file, entry.local]))
  const change = new Map(
    records.map((entry) => [entry.file, entry.pullRequest])
  )

  assert.equal(
    assigned.get(
      'apps/asyra-design/scripts/__tests__/native-client-admission.test.mjs'
    ),
    'daily'
  )
  for (const file of [
    'packages/render-engine-pixi/src/__tests__/shared-program-browser.test.ts',
    'packages/ai-agent-runtime/src/__tests__/native-provider.test.mjs',
    'apps/asyra-design/server/__tests__/native-output-observation.integration.test.ts'
  ]) {
    assert.equal(assigned.get(file), 'manual', file)
    assert.equal(change.get(file), 'none')
    const plan = scope([file])

    assert.deepEqual(plan.unknownPaths, [])
    assert.ok(
      plan.executionPlan.checks.repositoryScripts.tests?.includes(
        'scripts/__tests__/validation-inventory.test.mjs'
      )
    )
    assert.deepEqual(plan.executionPlan.checks.e2e.selected, [])
    assert.deepEqual(
      plan.workspaceMatrix.map((w) => w.testSelection.mode),
      ['not-selected']
    )
  }

  assert.equal(change.get(profile), 'edited')
  assert.equal(change.get(bim + '/e2e/move-completion.spec.ts'), 'none')
  assert.equal(change.get(field + '/e2e/camera-touch.spec.ts'), 'none')
  assert.equal(local.get(bim + '/e2e/move-completion.spec.ts'), 'edited')
  assert.equal(local.get(field + '/e2e/camera-touch.spec.ts'), 'companion')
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
    assigned.get('tools/flow-inspector/__tests__/plan-flow-documents.test.mjs'),
    'excluded'
  )
})

test('daily runs exclude serial workspace build regressions and do not run naming twice', () => {
  const { repositoryScripts } = scope([], 'daily').executionPlan.checks

  assert.equal(repositoryScripts.mode, 'files')
  const reserved = [
    ...policy.repositoryScriptGroups.buildExecution.tests,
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
    [...nodeTestArgs, daily[0]],
    [...nodeTestArgs, '--test-concurrency=1', ...builds]
  ])
})

test('a passing sibling cannot hide an empty Node test file', () => {
  const files = [
    'scripts/__tests__/main-integration.test.mjs',
    'scripts/__tests__/workspace-automation.test.mjs'
  ]
  const env = { ...process.env }

  delete env.NODE_TEST_CONTEXT
  let observed = false

  runTestFiles(files, (command, args) => {
    const result = spawnSync(
      command,
      [
        ...args.slice(0, -files.length),
        '--test-name-pattern=^Design production reporter probe$',
        'scripts/__tests__/fixtures/artifact-probe.mjs',
        'scripts/__tests__/fixtures/sibling-probe.mjs'
      ],
      { env, encoding: 'utf8', timeout: 30000 }
    )

    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /No executed tests.*sibling-probe/)
    observed = true
  })
  assert.ok(observed)
})

test('the scheduled Playwright command rejects missing or expanded inputs before spawning a browser', async () => {
  const { scheduledBrowserArgs } = await import('../ci/browser-policy.cjs')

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
    (s) =>
      s.workspaces.manual.NATIVE_DELIVERY_CODEX.push('apps/missing.test.ts'),
    (s) =>
      s.workspaces.manual.NATIVE_DELIVERY_CODEX.push(
        s.workspaces.manual.HIERARCHY_PROBE_BROWSER[0]
      ),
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

test('local impact - named runner configurations stay with the relevant checks without selecting release artifacts', () => {
  const directory = 'apps/asyra-design'
  const config = directory + '/playwright.collaboration.config.ts'
  const single = localScope([config])

  assert.deepEqual(single.executionPlan.checks.productionArtifacts.apps, [])
  assert.deepEqual(
    single.executionPlan.checks.productionArtifacts.postMergeApps,
    []
  )
  assert.deepEqual(single.executionPlan.checks.e2e.selected, ['collaboration'])
  assert.deepEqual(
    single.workspaceMatrix.map((w) => w.directory),
    [directory]
  )
  assert.equal(single.workspaceMatrix[0].testSelection.mode, 'not-selected')
  const mixed = localScope([config, directory + '/src/main.ts'])

  assert.ok(
    mixed.executionPlan.checks.productionArtifacts.apps.includes('asyra-design')
  )
})

test('local impact - nested website browser specs cannot select the entire site unit suite', () => {
  const directory = 'apps/asyra-framework-site'
  const spec = directory + '/__tests__/e2e/site-interaction-analytics.spec.ts'
  const config = directory + '/playwright.config.ts'

  const site = (paths) =>
    localScope(paths).workspaceMatrix.find((w) => w.directory === directory)

  for (const paths of [[spec], [config], [spec, config]]) {
    const actual = site(paths)

    assert.equal(actual.testSelection.mode, 'not-selected')
    assert.equal(actual.e2eSelection.mode, 'related')
    assert.ok(actual.e2eSelection.inputs.length)
    if (paths.includes(spec)) {
      assert.ok(actual.e2eSelection.inputs.includes(spec))
    }
  }

  assert.equal(
    site([spec, directory + '/app/page.tsx']).testSelection.mode,
    'full'
  )
})

test('experiment-only Sim files are never automatically admitted and mixed files keep their ordinary cases', async () => {
  const { testInventory } = await import('../ci/cadence-inventory.mjs')
  const { validSupervisedSelection, matchesScheduledFiles } =
    await import('../ci/supervised-policy.cjs')
  const directory = 'apps/asyra-sim'
  const prefix = 'src/analysis/methods/__tests__/'
  const file = prefix + 'component-prior-gates.manual.test.ts'
  const path = directory + '/' + file
  const manual = testInventory().filter(
    (r) => r.file.startsWith(directory + '/src/') && r.cadence === 'manual'
  )

  assert.ok(manual.some((r) => r.file === path))

  const selected = (paths, cadence) =>
    scope(paths, cadence).workspaceMatrix.find((w) => w.directory === directory)
      .testSelection

  assert.equal(selected([path], 'change').mode, 'not-selected')
  assert.ok(
    scope([path]).executionPlan.checks.repositoryScripts.tests?.includes(
      'scripts/__tests__/validation-inventory.test.mjs'
    )
  )
  for (const cadence of ['change', 'daily', 'weekly', 'full', 'release']) {
    const selection = selected([directory + '/vite.config.ts'], cadence)

    assert.equal(selection.mode, 'files')
    if (cadence !== 'change') {
      assert.ok(
        matchesScheduledFiles({ directory, testSelection: selection }, cadence)
      )
      const incomplete = { ...selection, inputs: selection.inputs.slice(1) }

      assert.equal(
        matchesScheduledFiles(
          { directory, testSelection: incomplete },
          cadence
        ),
        false
      )
    }

    assert.ok(
      selection.inputs.includes(prefix + 'nonwarning-boundary-profile.test.ts')
    )
    for (const row of manual) {
      assert.ok(
        !selection.inputs.includes(row.file.slice(directory.length + 1)),
        row.file
      )
    }

    assert.equal(
      validSupervisedSelection(
        { directory, testSelection: { mode: 'files', inputs: [file] } },
        { cadence, changedPaths: [path] }
      ),
      false
    )
  }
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

  assert.ok(selection([], 'weekly').inputs.includes(heavy))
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

test('workspace supervisor fixtures run once through their own shared contract', () => {
  for (const dir of [field, 'apps/asyra-sim']) {
    const helper = dir + '/scripts/supervise-tests.py'
    const scripts = [...manifests.values()].find((w) => w.directory === dir)
      .manifest.scripts

    for (const file of policy.registeredScriptTests.filter((f) =>
      f.startsWith(dir + '/scripts/__tests__/supervise-')
    )) {
      for (const files of [
        [helper],
        [helper, profile],
        [helper, 'sdk/fieldscope/src/domain/crop-models.ts']
      ]) {
        assert.deepEqual(
          scope(files).executionPlan.checks.repositoryScripts.tests.filter(
            (f) => f === file
          ),
          [file]
        )
      }

      for (const mode of ['hosted', 'daily']) {
        assert.deepEqual(
          repositoryTests(mode).filter((f) => f === file),
          [file]
        )
      }

      assert.ok(
        scripts['test:supervisor']
          .split(/\s+/)
          .includes(file.slice(dir.length + 1))
      )
      assert.doesNotMatch(scripts['test:ci'], /node --test|test:supervisor/)
    }
  }
})

test('local impact - manual Design specs stay classified on direct edits without scheduling functional or shared suites', () => {
  const owner = 'apps/asyra-design'

  for (const file of testCadence.browser[owner].manual) {
    const result = localScope([owner + '/' + file])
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

test('local impact - every desktop GPU proof has a real software companion and never enters hosted runs', () => {
  const peers = testCadence.browserCadence.desktopGpuCompanions
  const owner = testCadence.browser[field]

  assert.ok(Object.keys(peers).length)
  assert.deepEqual(owner.hardware.toSorted(), Object.keys(peers).sort())
  for (const [file, companion] of Object.entries(peers)) {
    const proof = field + '/' + file
    const companionFile = field + '/' + companion
    const plan = localScope([proof])
    const selected = plan.workspaceMatrix.find((w) => w.directory === field)

    assert.ok(owner.daily.includes(companion))
    assert.deepEqual(selected.e2eSelection.inputs, [companionFile])
    for (const cadence of ['daily', 'weekly', 'release', 'full']) {
      const scheduled = scope([], cadence).workspaceMatrix.find(
        (w) => w.directory === field
      )

      assert.ok(!scheduled.e2eSelection.inputs.includes(proof))
    }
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

  for (const suite of testCadence.e2eSuites) {
    assert.ok(!suite.supportInputs.some((file) => wrappers.includes(file)))
  }

  for (const files of [[], ['sdk/fieldscope/src/domain/crop-models.ts']]) {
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
