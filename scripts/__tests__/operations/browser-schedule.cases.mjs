import { condition } from '../../../.github/__tests__/workflow-values.mjs'
import { profileSelection } from '../../../.github/__tests__/workflow-programs.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import yaml from 'js-yaml'
import {
  functionalFilters,
  verifyFunctionalReport,
  testCadence
} from '../../ci-cadence.mjs'
import {
  schedule,
  verifySchedule,
  verifiedWeeklyJobs,
  weeklyCoverage
} from '../../ci/e2e/schedule.mjs'
import { scheduledDesign, selectedDesign } from '../../ci/design-admission.mjs'
import {
  scheduledBrowserArgs,
  scheduledFiles
} from '../../ci/browser-policy.cjs'
const bim = 'apps/asyra-bim'

const workflow = (name) =>
  yaml.load(readFileSync('.github/workflows/' + name + '.yml', 'utf8'))

const identity = {
  repository: 'example/owner',
  integration: '7'.repeat(40),
  run: '11',
  attempt: '1',
  event: 'schedule',
  ref: 'refs/heads/main'
}
const profiles = {
  heavy: ['deep'],
  source: ['surface'],
  remaining: ['rest'],
  all: ['deep', 'surface', 'rest']
}

const build = (cadence) => schedule(cadence, identity, profiles)

test('only an explicit cadence admits browser, profile and hardware jobs with current immutable inputs', () => {
  for (const cadence of ['change', '', undefined, 'release', 'full']) {
    assert.throws(() => build(cadence))
  }

  for (const event of [
    'push',
    'workflow_call',
    'pull_request',
    'pull_request_target',
    'merge_group'
  ]) {
    assert.throws(() => schedule('daily', { ...identity, event }, profiles))
  }

  const daily = build('daily')
  const weekly = build('weekly')

  assert.deepEqual(daily.profiles, { source: ['surface'], remaining: ['rest'] })
  assert.deepEqual(weekly.profiles, {
    source: ['surface'],
    remaining: ['rest'],
    heavy: ['deep']
  })
  assert.throws(() =>
    schedule('daily', identity, { ...profiles, heavy: profiles.source })
  )
  assert.throws(() =>
    schedule('weekly', identity, { ...profiles, all: ['deep'] })
  )
  assert.deepEqual(daily.bimLandmarks, ['taipei', 'bridge'])
  assert.ok(
    !weekly.bimBrowser.files.includes(
      bim + '/' + testCadence.browser[bim].landmarkFile
    )
  )
  assert.ok(weekly.bimHardware.includes('landmark-admission'))
  assert.equal(new Set(daily.workspace.map((row) => row.directory)).size, 13)
  for (const plan of [daily, weekly]) {
    const consumers = plan.workspace.filter(
      (row) => row.directory === 'sdk/bim'
    )

    assert.equal(consumers.length, 1)
    assert.equal(consumers[0].kind, 'consumer')
    assert.equal(consumers[0].task, 'test:e2e:consumer')
  }

  for (const { directory, files, kind } of daily.workspace) {
    const expected = weekly.workspace.filter(
      (row) => row.directory === directory
    )

    const perFile = testCadence.browser[directory]?.fullSceneFiles

    assert.equal(
      expected.length,
      perFile ? scheduledFiles(directory, 'weekly').length : 1
    )
    assert.ok(
      files.every((file) => expected.some((row) => row.files.includes(file)))
    )
    assert.equal(kind === 'consumer', files.length === 0)
  }

  const stamp = digest(weekly)

  assert.equal(verifySchedule(weekly, identity, stamp), stamp)
  assert.throws(() => verifySchedule(weekly, identity))
  for (const [key, value] of Object.entries({
    attempt: '2',
    run: '15',
    integration: '8'.repeat(40),
    repository: 'other/owner',
    ref: 'refs/heads/other'
  })) {
    assert.throws(() =>
      verifySchedule(weekly, { ...identity, [key]: value }, stamp)
    )
  }

  assert.throws(() =>
    verifySchedule({ ...weekly, workspace: [] }, identity, stamp)
  )
  assert.throws(() => verifySchedule(weekly, identity, ''))
})

for (const [owner, dailyCount, weeklyCount] of [
  ['apps/asyra-office', 2, 8],
  ['apps/asyra-quake', 5, 8],
  ['experiments/asyra-relief', 5, 10]
]) {
  test('scheduled jobs isolate every selected scene file in ' + owner, () => {
    for (const cadence of ['daily', 'weekly']) {
      const tasks = build(cadence).workspace.filter(
        (row) => row.directory === owner
      )
      const expected = scheduledFiles(owner, cadence)

      assert.equal(tasks.length, cadence === 'daily' ? dailyCount : weeklyCount)
      assert.deepEqual(
        tasks.flatMap((row) => row.files),
        expected
      )
      for (const { files } of tasks) {
        assert.equal(files.length, 1)
        const args = scheduledBrowserArgs(owner, files, false, cadence)

        assert.deepEqual(args.slice(-3), [
          '--global-timeout',
          '1800000',
          files[0].slice(owner.length + 1)
        ])
        assert.throws(() => scheduledBrowserArgs(owner, files))
        assert.ok(
          !scheduledBrowserArgs(owner, files, true).includes('--global-timeout')
        )
        for (const local of [true, false]) {
          const report =
            '/project/tmp/' +
            (local ? 'local' : 'scheduled') +
            '.playwright.json'
          const isolated = scheduledBrowserArgs(
            owner,
            files,
            local,
            cadence,
            report
          )

          assert.ok(isolated.includes('--output'))
          assert.equal(
            isolated[isolated.indexOf('--output') + 1],
            report + '.artifacts'
          )
          assert.equal(isolated.at(-1), files[0].slice(owner.length + 1))
          assert.equal(isolated.includes('--global-timeout'), !local)
        }
      }

      for (const files of [
        [],
        expected,
        [expected[0], expected[0]],
        [owner + '/' + testCadence.browser[owner].hardware[0]],
        ['--list']
      ]) {
        assert.throws(() => scheduledBrowserArgs(owner, files, false, cadence))
      }
    }

    assert.throws(() =>
      scheduledBrowserArgs(
        owner,
        [owner + '/' + testCadence.browser[owner].weekly[0]],
        false,
        'daily'
      )
    )
  })
}

test('a daily trigger needs a successful matching weekly run in the same Taipei period', () => {
  const expected = { ...identity, created: '2026-12-19T21:03:59Z' }
  const previous = {
    event: 'schedule',
    path: '.github/workflows/weekly.yml',
    head_branch: 'main',
    head_sha: identity.integration,
    id: 8,
    run_attempt: 1,
    status: 'completed',
    conclusion: 'success',
    created_at: '2026-12-19T16:22:30Z',
    head_repository: { full_name: identity.repository }
  }

  assert.equal(weeklyCoverage(expected, previous), true)
  for (const [key, value] of Object.entries({
    head_repository: null,
    head_branch: 'develop',
    head_sha: 'a'.repeat(40),
    event: 'workflow_dispatch',
    path: 'other',
    status: 'queued',
    conclusion: 'failure',
    created_at: '2026-12-19T15:58:59Z',
    id: 15,
    run_attempt: 0
  })) {
    assert.equal(
      weeklyCoverage(expected, { ...previous, [key]: value }),
      false,
      key
    )
  }

  assert.equal(
    weeklyCoverage({ ...expected, event: 'workflow_dispatch' }, previous),
    false
  )
})
test('scheduled Design producers reject absent selections, manual performance and sibling suites', () => {
  for (const bad of [
    '[]',
    '{}',
    '["functional","functional"]',
    '["other"]',
    'null',
    ''
  ]) {
    assert.throws(() => selectedDesign(bad))
  }

  assert.deepEqual(selectedDesign('["functional"]'), ['functional'])
  const scheduled = scheduledDesign('functional', 'schedule')

  assert.ok(scheduled.files.length > 0)
  const daily = testCadence.browser['apps/asyra-design']

  for (const file of [...daily.manual, ...daily.daily]) {
    assert.ok(!scheduled.files.includes(file), file)
  }

  for (const suite of ['render-contracts', 'collaboration']) {
    assert.equal(scheduledDesign(suite, 'workflow_dispatch').files.length, 1)
  }

  assert.throws(() => scheduledDesign('functional', 'pull_request'))
  assert.throws(() => scheduledDesign(undefined, 'schedule'))
  assert.throws(() => scheduledDesign('unknown', 'schedule'))
})
test('functional filters reject command flags and missing or unexecuted selections', () => {
  for (const input of ['null', '{}', '["--list"]', '["e2e/../x.spec.ts"]']) {
    assert.throws(() => functionalFilters(input))
  }

  const report = {
    errors: [],
    suites: [
      {
        specs: [
          {
            file: 'app.spec.ts',
            tests: [{ results: [{ status: 'passed' }] }]
          }
        ]
      }
    ]
  }
  const filter = '["e2e/app.spec.ts"]'

  assert.doesNotThrow(() => verifyFunctionalReport(filter, report))
  assert.throws(() =>
    verifyFunctionalReport('["e2e/selection.spec.ts"]', report)
  )
  report.suites[0].specs[0].tests[0].results[0].status = 'skipped'
  assert.throws(() => verifyFunctionalReport(filter, report))
})

test('manual BIM video remains opt-in and default creation stays covered by scheduled cases', () => {
  const manual = bim + '/e2e/creation-recording.spec.ts'
  const proof = bim + '/e2e/default-creation.spec.ts'

  const weekly = build('weekly').bimBrowser

  assert.equal(weekly.files.filter((file) => file === proof).length, 1)
  assert.ok(!weekly.files.includes(manual))
})

test('BIM parallel browser groups preserve every selected file and leave other workspaces intact', async () => {
  const { partitionBimBrowser } = await import('../../ci-cadence.mjs')
  const files = [
    'depth',
    'move-completion',
    'studio',
    'data-flow',
    'properties',
    'sampling',
    'tools',
    'component-creation'
  ].map((name) => bim + '/e2e/' + name + '.spec.ts')
  const other = {
    directory: 'apps/asyra-design',
    e2eSelection: { mode: 'related', inputs: ['design'] }
  }
  const owner = {
    directory: bim,
    e2eSelection: { mode: 'related', inputs: files }
  }
  const matrix = [structuredClone(other), owner]
  const plan = partitionBimBrowser(matrix, 'weekly')

  assert.deepEqual(matrix[0], other)
  assert.deepEqual(
    [...plan.files, ...owner.e2eSelection.inputs].sort(),
    [...files].sort()
  )
  assert.equal(owner.e2eSelection.mode, 'not-selected')
  assert.deepEqual(owner.e2eSelection.inputs, [])
  assert.ok(plan.shards.length >= 2)
  assert.deepEqual(partitionBimBrowser(matrix).shards, [])
  assert.deepEqual(partitionBimBrowser([]).shards, [])
  const { jobs } = workflow('scheduled')

  assert.ok(jobs.verify.needs.includes('bim-browser'))
  assert.equal(jobs['bim-browser'].strategy['fail-fast'], false)
  assert.match(jobs['bim-browser'].strategy.matrix.shard, /bim_browser_shards/)
  assert.ok(
    jobs.verify.steps.some((step) =>
      step.run?.includes('browser-shards.mjs verify')
    )
  )
})

test('BIM parallel reports require each case exactly once on the selected revision', async () => {
  const { verifyShards, casesIn } =
    await import('../../../apps/asyra-bim/scripts/browser-reports.mjs')

  const spec = (id) => ({
    id,
    file: id + '.spec.ts',
    ok: true,
    tests: [
      {
        status: 'expected',
        expectedStatus: 'passed',
        results: [{ status: 'passed' }]
      }
    ]
  })

  const report = (...ids) => ({
    errors: [],
    suites: [{ specs: ids.map(spec) }]
  })

  const scene = report('scene')

  scene.suites[0].specs[0].tags = ['full-model']
  assert.equal(casesIn(scene, false)[0].fullModel, true)
  const manifest = casesIn(report('a', 'b', 'c', 'd'), false)
  const plan = {
    files: manifest.map((c) => bim + '/e2e/' + c.file),
    shards: [1, 2]
  }
  const results = plan.shards.map((shard) => ({
    shard,
    identity: 'head',
    manifest,
    parts: [
      {
        part: { fullModel: false, index: shard, total: 4 },
        report: shard === 1 ? report('a') : report('b')
      },
      {
        part: { fullModel: false, index: shard + 2, total: 4 },
        report: shard === 1 ? report('c') : report('d')
      }
    ]
  }))

  assert.equal(verifyShards(plan, 'head', results), 4)
  const reordered = structuredClone(results)

  reordered[0].parts[0].report = report('b')
  reordered[1].parts[0].report = report('a')
  assert.equal(verifyShards(plan, 'head', reordered), 4)
  for (const mutate of [
    (r) => r.pop(),
    (r) => r.push(r[0]),
    (r) => (r[1].identity = 'old'),
    (r) => (r[1].shard = 1),
    (r) => r[0].manifest.pop(),
    (r) => (r[1].parts[0].part.index = 1),
    (r) => r[0].parts[0].report.suites[0].specs.pop(),
    (r) => {
      r[0].parts[0].report = report('a', 'c')
      r[0].parts[1].report = report()
    },
    (r) => (r[0].parts[0].report.suites[0].specs[0].id = 'b'),
    (r) => (r[1].parts[0].report = report('a', 'c')),
    (r) => (r[0].parts[0].report.suites[0].specs[0].file = 'outside.spec.ts'),
    (r) => r[0].parts[0].report.errors.push({ message: 'aborted' }),
    (r) =>
      r[0].parts[0].report.suites[0].specs[0].tests[0].results.push({
        status: 'passed'
      }),
    (r) =>
      (r[0].parts[0].report.suites[0].specs[0].tests[0].results[0].status =
        'skipped'),
    (r) =>
      (r[0].parts[0].report.suites[0].specs[0].tests[0].results[0].status =
        'failed')
  ]) {
    const bad = JSON.parse(JSON.stringify(results))

    mutate(bad)
    assert.throws(() => verifyShards(plan, 'head', bad))
  }
})

test('BIM parallel batches give full-model work its own process without losing ordinary cases', async () => {
  const { browserParts } =
    await import('../../../apps/asyra-bim/scripts/browser-reports.mjs')
  const cases = Array.from({ length: 17 }, (_, i) => ({
    fullModel: i % 6 === 0
  }))
  const workers = Array.from({ length: 5 }, (_, i) =>
    browserParts(cases, 5, i + 1)
  )

  for (const worker of workers.slice(0, 3)) {
    assert.equal(worker.length, 1)
    assert.ok(worker[0].fullModel)
  }

  const batches = workers.flat().filter((part) => !part.fullModel)

  assert.deepEqual(
    batches.map((p) => p.index).sort((a, b) => a - b),
    Array.from({ length: 14 }, (_, i) => i + 1)
  )
  assert.ok(batches.every((p) => p.total === 14))
  assert.deepEqual(browserParts(cases.slice(0, 1), 1, 1), [
    { fullModel: true, index: 1, total: 1 }
  ])
  assert.equal(browserParts(cases, 1, 1).length, 17)
})

test('BIM parallel subsets schedule every model exactly once when cases outnumber workers', async () => {
  const { browserParts } =
    await import('../../../apps/asyra-bim/scripts/browser-reports.mjs')

  for (let models = 0; models <= 6; models++) {
    const cases = Array.from({ length: 6 }, (_, i) => ({
      fullModel: i < models
    }))

    for (let total = 1; total <= cases.length; total++) {
      const workers = Array.from({ length: total }, (_, i) =>
        browserParts(cases, total, i + 1)
      )

      assert.ok(workers.every((worker) => worker.length > 0))
      for (const fullModel of [true, false]) {
        const parts = workers.flat().filter((p) => p.fullModel === fullModel)
        const count = fullModel ? models : cases.length - models

        assert.equal(parts.length, count)

        assert.ok(parts.every((part) => part.total === parts.length))
        assert.deepEqual(
          parts.map((part) => part.index).sort((a, b) => a - b),
          Array.from({ length: parts.length }, (_, i) => i + 1)
        )
      }
    }
  }
})

test('BIM parallel jobs isolate adjacent creation workloads within the worker budget', async () => {
  const { partitionBimBrowser } = await import('../../ci-cadence.mjs')
  const { browserParts } =
    await import('../../../apps/asyra-bim/scripts/browser-reports.mjs')
  const files = Array.from(
    { length: 65 },
    (_, i) => bim + '/e2e/work-' + i + '.spec.ts'
  )
  const plan = partitionBimBrowser(
    [
      {
        directory: bim,
        e2eSelection: { mode: 'related', inputs: files }
      }
    ],
    'weekly'
  )
  // Separate modifier and drag gestures, one Taipei trace and five bridge windows.
  const inventory = Array.from({ length: 303 }, (_, index) => ({
    fullModel: index < 31
  }))
  const workers = plan.shards.map((shard) =>
    browserParts(inventory, plan.shards.length, shard)
  )
  const individual = workers.flat().filter((p) => !p.fullModel)

  assert.equal(individual.length, 272)
  assert.ok(individual.every((part) => part.total === 272))
  assert.equal(workers.filter((worker) => worker[0].fullModel).length, 31)
  assert.ok(workers.every((worker) => worker.length <= 12))
  assert.ok(
    workers.every(
      (worker) => !worker.some((p) => p.fullModel) || worker.length === 1
    )
  )
  assert.equal(
    workflow('scheduled').jobs['bim-browser'].strategy['max-parallel'],
    4
  )
})

test('BIM parallel browser workers verify presentation before running any selected case', async () => {
  const jobs = workflow('scheduled').jobs
  const command = jobs['bim-browser'].steps.find((step) =>
    step.run?.includes('browser-shards.mjs run')
  ).run

  assert.match(
    command,
    /xvfb-run[\s\S]*scripts\/playwright-display\.ts[\s\S]*browser-shards\.mjs run/
  )
  assert.equal(jobs['bim-browser']['timeout-minutes'], 30)
})

test('the scheduled artifact and fixture jobs cover each dedicated contract once and do not invoke source suites', async () => {
  const { commandFixtures } = await import('../../ci/operations/suites.mjs')
  const jobs = workflow('source-schedule').jobs

  assert.match(
    condition(jobs['command-fixtures'].if),
    /inputs.cadence != 'daily'/
  )
  assert.equal(commandFixtures.length, 5)
  assert.equal(new Set(commandFixtures).size, 5)
  for (const file of commandFixtures) {
    assert.match(
      file,
      /^scripts\/__tests__\/(?:app-update-fixtures|workspace-build-(?:direct|turbo)-(?:local|ci))\.test\.mjs$/
    )
    assert.ok(readFileSync(file, 'utf8').length)
  }

  const production = workflow('production-artifacts').jobs[
    'production-artifact-tests'
  ]
  const steps = production.steps.filter(
    (step) =>
      step.run?.includes('test:bundles') ||
      step.run?.includes('test:framework-bundles')
  )

  assert.deepEqual(
    steps.map((step) => step.run),
    [
      'yarn workspace @asyra/asyra-design test:bundles',
      'yarn workspace @asyra/asyra-design test:framework-bundles'
    ]
  )
  for (const step of steps) {
    assert.match(step.if, /contains\(fromJSON\(inputs.apps\), 'asyra-design'\)/)
  }

  const scripts = JSON.parse(
    readFileSync('apps/asyra-design/package.json', 'utf8')
  ).scripts
  const files = steps.flatMap(({ run }) =>
    scripts[run.split(' ').at(-1)]
      .split(/\s+/)
      .filter((w) => !w.startsWith('-') && w !== 'node')
  )

  assert.equal(files.length, 4)
  assert.equal(new Set(files).size, 4)
  for (const file of files) {
    assert.match(file, /production-(bundle|exclusion)\.test\.mjs$/)
  }
})

test('weekly verification locates the exact successful attempt across all job pages', () => {
  const run = { id: 10, run_attempt: 3 }
  const loads = []
  const job = {
    name: 'Weekly / Verify scheduled coverage',
    conclusion: 'success',
    run_attempt: 3,
    run_id: 10
  }

  const page = (last) => (path) => {
    loads.push(path)

    return {
      total_count: 101,
      jobs: path.endsWith('page=1')
        ? Array(100).fill({ name: 'worker' })
        : [last]
    }
  }

  assert.equal(verifiedWeeklyJobs(run, page(job)), true)
  assert.deepEqual(loads, [
    'runs/10/attempts/3/jobs?per_page=100&page=1',
    'runs/10/attempts/3/jobs?per_page=100&page=2'
  ])
  for (const delta of [
    { run_id: 11 },
    { run_attempt: 1 },
    { conclusion: 'skipped' }
  ]) {
    assert.equal(verifiedWeeklyJobs(run, page({ ...job, ...delta })), false)
  }
})

const readText = (file) => readFileSync(file, 'utf8')

test('scheduled profiles bind the exact selection and reserve cleanup time for the supervisor', () => {
  const profile = yaml.load(
    readText('.github/workflows/fieldscope-profile.yml')
  )

  assert.match(
    readText('apps/asyra-fieldscope/scripts/supervise-tests.py'),
    /DEFAULT_HARD_STOP_MS = 20 \* 60 \* 1000/u
  )
  assert.ok(
    profile.jobs.profile['timeout-minutes'] > 20 &&
      profile.jobs.profile['timeout-minutes'] <= 30,
    'The bounded job must reserve setup and artifact time around the unchanged 20-minute supervisor deadline'
  )
  assert.equal(profile.on.workflow_call.inputs.files.required, true)
  assert.equal(profile.on.workflow_call.inputs.group.required, true)
  assert.ok(
    profile.jobs.profile.steps.some(
      (step) => step.with?.ref === '${{ github.sha }}'
    )
  )
  assert.ok(
    profile.jobs.profile.steps.some(
      (step) =>
        step.run ===
        'yarn turbo run react:build --filter=@asyra/asyra-fieldscope --concurrency=2'
    )
  )
  const run = profile.jobs.profile.steps.find(
    (step) => step.run && profileSelection(step.run)
  )

  assert.equal(run.env.PROFILE_FILES, '${{ inputs.files }}')
  assert.equal(run.env.PROFILE_GROUP, '${{ inputs.group }}')
})

test('Asyra FieldScope profile failures retain complete bounded supervision artifacts', () => {
  const profile = yaml.load(
    readText('.github/workflows/fieldscope-profile.yml')
  )
  const upload = profile.jobs.profile.steps.find((step) =>
    step.uses?.startsWith('actions/upload-artifact@')
  )

  assert.ok(upload, 'profile diagnostics must survive the ephemeral runner')
  assert.equal(condition(upload.if), 'always()')
  assert.equal(
    upload.with.name,
    'fieldscope-profile-${{ inputs.group }}-${{ strategy.job-index }}'
  )
  assert.equal(
    upload.with.path,
    'apps/asyra-fieldscope/.artifacts/test-supervision/'
  )
  assert.equal(upload.with['include-hidden-files'], true)
})

test('only the designated main runner can measure BIM hardware contracts one at a time', () => {
  const gate = workflow('scheduled').jobs['bim-performance']

  assert.deepEqual(gate['runs-on'], ['self-hosted', 'bim-gpu'])
  assert.equal(gate.strategy['max-parallel'], 1)
  assert.equal(gate.strategy['fail-fast'], false)
  for (const marker of [
    "github.ref == 'refs/heads/main'",
    "vars.BIM_GPU_CI == 'true'",
    'schedule',
    'workflow_dispatch'
  ]) {
    assert.ok(condition(gate.if).includes(marker))
  }

  assert.match(gate.strategy.matrix.proof, /needs.scope.outputs.bim_hardware/)
  assert.ok(
    gate.steps.some((step) =>
      step.run?.includes('e2e/${{ matrix.proof }}.spec.ts')
    )
  )
  assert.ok(
    gate.steps.some((step) => step.with?.name?.includes('matrix.proof'))
  )
  const { hardware, timingOnHardware } = testCadence.browser[bim]
  const proofs = [...hardware, ...timingOnHardware]
    .map((file) => file.slice(4, -8))
    .sort()

  for (const cadence of ['daily', 'weekly']) {
    assert.deepEqual([...build(cadence).bimHardware].sort(), proofs)
  }

  for (const file of ['creation-performance', 'landmark-performance']) {
    assert.ok(
      build('weekly').bimBrowser.files.includes(
        bim + '/e2e/' + file + '.spec.ts'
      )
    )
  }
})
