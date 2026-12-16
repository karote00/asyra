import './ci-precision.cases.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import yaml from 'js-yaml'
import { checkHardwareRouting } from './ci-hardware.cases.mjs'
import {
  testCadence,
  functionalFilters,
  verifyFunctionalReport
} from '../ci-cadence.mjs'
import { classifyChanges, readWorkspaceManifests } from '../ci-scope.mjs'
import {
  readValidationPlan,
  validationCheckCommands
} from '../validation-checks.mjs'

const manifests = readWorkspaceManifests(process.cwd())

const classify = (files, cadence = 'change') =>
  classifyChanges(
    files,
    manifests,
    manifests,
    new Map(),
    new Map(),
    undefined,
    undefined,
    { cadence, local: true }
  )

const workspace = (result, directory) =>
  result.workspaceMatrix.find((w) => w.directory === directory)

test('FieldScope SDK inputs retain their greenhouse browser consumers', () => {
  for (const [source, expected] of [
    ['src/domain/crop-models.ts', 'public-greenhouse.spec.ts'],
    ['src/farm-document.ts', 'public-greenhouse.spec.ts'],
    ['src/index.ts', 'public-greenhouse.spec.ts'],
    ['src/engine/graphics.ts', 'panels.spec.ts'],
    ['src/render-app/site-geometry.ts', 'panels.spec.ts'],
    ['tsconfig.json', 'public-greenhouse.spec.ts']
  ]) {
    const result = classify(['sdk/fieldscope/' + source])

    assert.deepEqual(result.unknownPaths, [], source)
    const selection = workspace(result, 'apps/asyra-fieldscope').e2eSelection

    assert.ok(
      selection.inputs.some((f) => f.endsWith('/' + expected)),
      source
    )
  }
})

const bim = 'apps/asyra-bim'
const spatial = 'packages/preset/src/spatial/three-engine.ts'

const workflow = (name) =>
  yaml.load(readFileSync('.github/workflows/' + name + '.yml', 'utf8'))

test('local BIM changes preserve production reopen without running workspace or scheduled E2E', () => {
  const result = classify([bim + '/src/ui/studio.ts'])

  assert.equal(result.workspaceMatrix.length, 1)
  assert.equal(workspace(result, bim).e2eTask, 'test:e2e:ci')
  assert.deepEqual(result.relationshipMap.productionApps, ['asyra-bim'])

  for (const inputs of [
    [bim + '/src/ui/studio.ts'],
    [bim + '/src/ui/tree-pointer.ts'],
    [bim + '/src/demos/landmarks.ts'],
    [bim + '/src/domain/tools.ts'],
    [bim + '/package.json'],
    ['tsconfig.json'],
    [spatial],
    [bim + '/e2e/studio.spec.ts', bim + '/e2e/instance-editing.spec.ts'],
    [bim + '/e2e/creation-recording.spec.ts'],
    [bim + '/e2e/move-completion.spec.ts'],
    [bim + '/e2e/depth.spec.ts', bim + '/src/ui/studio.ts', spatial]
  ]) {
    const plan = classify(inputs)
    const { e2e, productionArtifacts } = plan.executionPlan.checks
    const selection = workspace(plan, bim).e2eSelection

    assert.equal(selection.mode, 'not-selected')
    assert.deepEqual(selection.inputs, [])
    assert.deepEqual(e2e.bimBrowser, { files: [], shards: [] })
    assert.deepEqual(e2e.bimLandmarks, [])
    assert.deepEqual(e2e.bimHardware, [])
    if (plan.relationshipMap.productionApps.includes('asyra-bim')) {
      assert.equal(productionArtifacts.bim, 'smoke')
    }
  }

  assert.equal(workspace(classify([bim + '/README.md']), bim), undefined)
})

test('BIM browser inventory assigns every file to one explicit cadence or special runner', async () => {
  const { verifyBrowserInventory } = await import('../ci-cadence.mjs')
  const policy = testCadence.browser[bim]

  verifyBrowserInventory(policy)
  for (const daily of [
    policy.daily.slice(1),
    [...policy.daily, 'e2e/move-completion.spec.ts'],
    [...policy.daily, 'e2e/missing-contract.spec.ts']
  ]) {
    assert.throws(() => verifyBrowserInventory({ ...policy, daily }))
  }

  assert.throws(() =>
    verifyBrowserInventory({
      ...policy,
      timingOnHardware: ['e2e/move-completion.spec.ts']
    })
  )
  assert.ok(policy.daily.includes('e2e/move-completion.spec.ts'))
  assert.deepEqual(policy.manual, [
    'e2e/creation-recording.spec.ts',
    'e2e/spatial-sampling.spec.ts',
    'e2e/temporal-sampling.spec.ts'
  ])
  assert.deepEqual(policy.preview, ['e2e/drag-preview.spec.ts'])
  for (const name of ['selection', 'component-creation', 'group-commands']) {
    assert.ok(policy.daily.includes('e2e/' + name + '.spec.ts'))
  }

  for (const name of [
    'studio',
    'drag-comparison',
    'depth',
    'surface-sampling'
  ]) {
    assert.ok(policy.weekly.includes('e2e/' + name + '.spec.ts'))
  }
})

test('BIM schedules keep all unit tests and limit repeated setup while retaining both model jobs', () => {
  const weekly = classify([], 'weekly').executionPlan.checks.e2e.bimBrowser

  for (const cadence of ['daily', 'weekly', 'full', 'release']) {
    const result = classify([], cadence)
    const { e2e, productionArtifacts } = result.executionPlan.checks

    assert.equal(workspace(result, bim).testSelection.mode, 'full')
    assert.equal(workspace(result, bim).e2eSelection.mode, 'not-selected')
    assert.deepEqual(
      e2e.bimBrowser.files.filter((file) =>
        file.endsWith('/move-completion.spec.ts')
      ),
      [bim + '/e2e/move-completion.spec.ts']
    )
    assert.equal(productionArtifacts.bim, 'landmarks')
    assert.deepEqual(e2e.bimLandmarks, ['taipei', 'bridge'])
    assert.equal(e2e.bimBrowser.shards.length, cadence === 'daily' ? 12 : 40)
    if (cadence !== 'daily') {
      assert.deepEqual(e2e.bimBrowser, weekly)
    }
  }
})

test('isolated 3D code keeps affected build and render consumers without unrelated Design journeys', () => {
  const result = classify([spatial])

  assert.ok(workspace(result, 'packages/preset'))
  assert.ok(workspace(result, 'apps/asyra-design'))
  assert.deepEqual(result.executionPlan.checks.e2e.selected, [
    'render-contracts'
  ])
  assert.equal(workspace(result, bim).e2eSelection.mode, 'not-selected')
  for (const app of ['asyra-sim', 'asyra-fieldscope']) {
    const item = workspace(result, 'apps/' + app)

    assert.equal(item.e2eSelection.mode, 'related', app)
    assert.ok(item.e2eSelection.inputs.length > 0)
  }

  assert.ok(
    !workspace(result, 'apps/asyra-sim').e2eSelection.inputs.some((file) =>
      file.includes('analysis-cancellation')
    )
  )
  const deleted = classify(['packages/preset/src/spatial/missing-file.ts'])

  assert.deepEqual(deleted.executionPlan.checks.e2e.selected, [
    'render-contracts'
  ])
  const mixed = classify([
    spatial,
    'apps/asyra-design/src/collaboration/publication-outbox.ts'
  ])

  assert.ok(mixed.executionPlan.checks.e2e.selected.includes('collaboration'))
})

test('Design keeps collaboration separate, maps local proofs and blocks unresolved changes', () => {
  const result = classify([
    'apps/asyra-design/src/collaboration/publication-outbox.ts'
  ])
  const checks = result.executionPlan.checks

  assert.ok(checks.e2e.selected.includes('collaboration'))
  assert.deepEqual(checks.e2e.selected, ['collaboration'])
  assert.deepEqual(checks.e2e.functionalFiles, [])
  const plan = readValidationPlan(result)

  assert.deepEqual(
    plan.e2eSuites.map((s) => s.id),
    ['collaboration']
  )

  const edited = classify(['apps/asyra-design/e2e/fill-patch.spec.ts'])

  assert.ok(
    edited.executionPlan.checks.e2e.functionalFiles.includes(
      'e2e/fill-patch.spec.ts'
    )
  )
  const unknown = classify(['apps/asyra-design/src/new-unknown-owner.ts'])

  assert.deepEqual(unknown.executionPlan.checks.e2e.functionalFiles, [])
  assert.deepEqual(unknown.executionPlan.checks.e2e.selected, [])
  assert.match(unknown.unknownPaths.join(' '), /new-unknown-owner/)
})

test('daily selects Apps, SDK and Preset and weekly includes Framework and larger contracts', () => {
  const daily = classify([], 'daily')
  const weekly = classify([], 'weekly')
  const release = classify([], 'release')

  assert.throws(() => classify([], 'typo'), /cadence/i)
  assert.equal(workspace(daily, 'packages/factory'), undefined)
  assert.deepEqual(daily.relationshipMap.fieldscopeProfileGroups.heavy, [])
  assert.ok(daily.relationshipMap.fieldscopeProfileGroups.source.length)
  assert.deepEqual(
    daily.relationshipMap.fieldscopeProfileFiles,
    workspace(daily, 'apps/asyra-fieldscope').profileSelection.files
  )
  assert.ok(
    !workspace(daily, bim).e2eSelection.inputs.includes(
      bim + '/e2e/instance-editing.spec.ts'
    )
  )
  assert.ok(
    !workspace(daily, bim).e2eSelection.inputs.includes(
      bim + '/e2e/renderer-detail-work.spec.ts'
    )
  )
  assert.ok(
    workspace(
      classify(['packages/factory/src/data-transact.ts']),
      'packages/factory'
    )
  )
  for (const result of [daily, weekly, release]) {
    const { bimBrowser } = result.executionPlan.checks.e2e
    const policy = testCadence.browser[bim]
    const expected = [
      ...policy.daily,
      ...(result === daily ? [] : policy.weekly)
    ]

    assert.deepEqual(
      [
        ...workspace(result, bim).e2eSelection.inputs,
        ...bimBrowser.files
      ].sort(),
      expected.map((file) => bim + '/' + file).sort()
    )
    assert.ok(bimBrowser.shards.length > 1)
    assert.ok(bimBrowser.shards.length <= bimBrowser.files.length)
    const commands = validationCheckCommands(
      readValidationPlan(result),
      'unused',
      process.cwd(),
      {}
    )

    assert.deepEqual(
      commands
        .filter((c) => c.id === 'e2e-bim-browser')
        .map((c) => c.args.slice(3)),
      [bimBrowser.files]
    )
    assert.deepEqual(result.executionPlan.checks.e2e.bimLandmarks, [
      'taipei',
      'bridge'
    ])
    assert.ok(workspace(result, 'packages/preset'))
    assert.ok(workspace(result, 'sdk/design'))
    assert.equal(
      workspace(result, 'apps/asyra-fieldscope').e2eSelection.mode,
      'related'
    )
    assert.equal(
      result.executionPlan.checks.productionArtifacts.bim,
      'landmarks'
    )
    assert.ok(result.executionPlan.checks.e2e.selected.includes('functional'))
    assert.ok(result.executionPlan.checks.e2e.functionalFiles.length > 0)
    assert.equal(result.executionPlan.checks.e2e.functionalMode, 'related')
  }

  for (const result of [weekly, release]) {
    assert.ok(workspace(result, 'packages/factory'))
    assert.equal(result.executionPlan.mode, 'full')
    assert.equal(
      result.executionPlan.cadence === 'weekly' ||
        result.executionPlan.cadence === 'release',
      true
    )
    assert.ok(result.relationshipMap.fieldscopeProfileGroups.source.length)
    assert.deepEqual(
      Object.values(result.relationshipMap.fieldscopeProfileGroups)
        .flat()
        .sort(),
      result.relationshipMap.fieldscopeProfileFiles.toSorted()
    )
  }
})

test('Taipei daily 05:00, weekly and manual large runs reuse CI without duplicating Design scheduling', () => {
  const daily = workflow('daily'),
    weekly = workflow('weekly')

  assert.deepEqual(daily.on.schedule, [{ cron: '0 21 * * *' }])
  assert.equal(weekly.on.schedule.length, 1)
  for (const [tier, flow] of Object.entries({ daily, weekly })) {
    assert.ok(Object.hasOwn(flow.on, 'workflow_dispatch'))
    assert.equal(flow.jobs.validate.uses, './.github/workflows/main.yml')
    assert.equal(flow.jobs.validate.with.cadence, tier)
  }

  assert.equal(workflow('e2e').on.schedule, undefined)
  const main = workflow('main')

  assert.ok(
    main.on.workflow_dispatch.inputs.cadence.options.includes('release')
  )
  assert.equal(main.on.workflow_call.inputs.cadence.type, 'string')
  const post = workflow('main-integration').jobs['post-merge-integration']

  assert.equal(post.needs, 'scope')
  assert.equal(post.with.bim_artifact, 'smoke')
  assert.ok(!main.jobs.validate.needs.includes('post-merge-integration'))
  assert.match(
    main.jobs['design-e2e'].with.relationship_map_digest,
    /needs.scope.outputs.relationship_map_digest/
  )
  for (const name of [
    'workspace-validation',
    'design-e2e',
    'production-artifacts'
  ]) {
    assert.match(main.jobs[name].if, /needs.scope.result == 'success'/)
  }

  assert.ok(main.jobs.validate.needs.includes('production-artifact-tests'))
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

test('BIM drag changes keep presentation on hardware and full-model handoffs on the weekly schedule', () => {
  const hardware = bim + '/e2e/multi-drag-performance.spec.ts'
  const handoff = bim + '/e2e/position-handoff-work.spec.ts'
  const preview = bim + '/e2e/drag-preview.spec.ts'
  const comparison = bim + '/e2e/drag-comparison.spec.ts'
  const changes = [hardware, handoff, preview, comparison]

  for (const files of [[hardware], [preview], changes]) {
    const result = classify(files)

    assert.equal(workspace(result, bim).e2eSelection.mode, 'not-selected')
    assert.deepEqual(result.executionPlan.checks.e2e.bimBrowser.files, [])
  }

  const weekly = classify([], 'weekly').executionPlan.checks.e2e

  assert.deepEqual(
    weekly.bimBrowser.files.filter((file) => changes.includes(file)).sort(),
    [comparison, handoff].sort()
  )
  assert.ok(weekly.bimHardware.includes('multi-drag-performance'))
})

test('hardware performance proofs run only on a configured trusted main runner', () => {
  const gate = workflow('main').jobs['bim-performance']

  assert.match(gate.if, /github.ref == 'refs\/heads\/main'/)
  assert.match(gate.if, /github.event_name != 'pull_request'/)
  assert.ok(
    gate.if.includes(
      `contains(fromJSON('["schedule","workflow_dispatch"]'), github.event_name)`
    )
  )
  assert.ok(
    gate.if.includes(
      `contains(fromJSON('["daily","weekly","release"]'), inputs.cadence)`
    )
  )
  assert.ok(!gate.if.includes('||'))
  assert.match(gate.if, /vars.BIM_GPU_CI == 'true'/)
  assert.ok(gate['runs-on'].includes('self-hosted'))
  assert.equal(gate.env.MODEL_HARDWARE_RENDER, '1')
  checkHardwareRouting({ gate, workflow, classify, workspace, bim })
  assert.ok(
    gate.steps.some(
      (s) =>
        s.if === "matrix.proof == 'multi-drag-performance'" &&
        s.env?.MODEL_DRAG_PREVIEW === '1' &&
        s.run?.includes('drag-preview.spec.ts')
    )
  )
  assert.ok(workflow('main').jobs.validate.needs.includes('bim-performance'))
})

test('BIM browser batches cover the scheduled inventory and allow focused local gestures', async () => {
  const { browserBatches } =
    await import('../../apps/asyra-bim/scripts/browser-batches.mjs')
  const policy = testCadence.browser[bim]
  const expected = [...policy.daily, ...policy.weekly]

  assert.throws(() => browserBatches([]), /Empty/)
  const all = browserBatches(expected)

  assert.deepEqual(all.flat().sort(), expected.sort())
  assert.equal(new Set(expected).size, expected.length)
  for (const file of expected) {
    assert.ok(readFileSync(bim + '/' + file, 'utf8').length > 0)
  }

  assert.deepEqual(browserBatches([bim + '/e2e/move-completion.spec.ts']), [
    ['e2e/move-completion.spec.ts']
  ])
  assert.deepEqual(browserBatches([bim + '/e2e/selection.spec.ts']), [
    ['e2e/selection.spec.ts']
  ])
  assert.throws(() => browserBatches(['--list']))
  assert.throws(() => browserBatches(['e2e/absent.spec.ts']))
  assert.throws(() =>
    browserBatches(['e2e/selection.spec.ts', 'e2e/selection.spec.ts'])
  )
})

test('each model receives an independent functional process and must supply its own passing observation', async () => {
  const { browserInvocations, requireModelResult } =
    await import('../../apps/asyra-bim/scripts/browser-batches.mjs')
  const file = 'e2e/instance-editing.spec.ts'
  const invocations = browserInvocations([file])

  assert.deepEqual(invocations, [
    { files: [file], model: 'taipei' },
    { files: [file], model: 'bridge' }
  ])
  assert.deepEqual(browserInvocations(['e2e/selection.spec.ts']), [
    { files: ['e2e/selection.spec.ts'] }
  ])
  const report = {
    suites: [
      {
        specs: [
          {
            title: 'taipei full App keeps instance identity',
            tests: [{ results: [{ status: 'passed' }] }]
          }
        ]
      }
    ]
  }

  assert.doesNotThrow(() => requireModelResult('taipei', report))
  assert.throws(() => requireModelResult('bridge', report))
  assert.throws(() =>
    requireModelResult('taipei', {
      suites: [...report.suites, ...report.suites]
    })
  )
  report.suites[0].specs[0].tests[0].results[0].status = 'skipped'
  assert.throws(() => requireModelResult('taipei', report))
})

test('independent landmark jobs run exactly once per selected model and never in ordinary browser batches', async () => {
  const { browserInvocations } =
    await import('../../apps/asyra-bim/scripts/browser-batches.mjs')
  const file = bim + '/e2e/instance-editing.spec.ts'
  const own = classify([], 'daily')
  const mixed = classify([file, bim + '/src/ui/studio.ts'])

  assert.deepEqual(own.executionPlan.checks.e2e.bimLandmarks, [
    'taipei',
    'bridge'
  ])
  assert.ok(!own.executionPlan.checks.e2e.bimBrowser.files.includes(file))
  assert.ok(!workspace(mixed, bim).e2eSelection.inputs.includes(file))
  assert.equal(workspace(mixed, bim).e2eSelection.mode, 'not-selected')
  assert.deepEqual(
    classify([bim + '/src/ui/studio.ts']).executionPlan.checks.e2e.bimLandmarks,
    []
  )
  assert.deepEqual(
    classify([bim + '/src/demos/landmarks.ts']).executionPlan.checks.e2e
      .bimLandmarks,
    []
  )
  const commands = validationCheckCommands(
    readValidationPlan(own),
    'unused',
    process.cwd(),
    own.identity ?? {}
  )
  const proofs = commands.filter((c) => c.id.startsWith('e2e-bim-landmark-'))

  assert.equal(proofs.length, 2)
  for (const model of ['taipei', 'bridge']) {
    const args = ['--landmark', model]

    assert.ok(proofs.some((c) => c.args.slice(-2).join(' ') === args.join(' ')))
    assert.deepEqual(browserInvocations(args), [
      { files: ['e2e/instance-editing.spec.ts'], model }
    ])
  }

  assert.throws(() => browserInvocations(['--landmark', 'other']))
  const jobs = workflow('main').jobs
  const gate = jobs['bim-landmarks']

  assert.ok(jobs.validate.needs.includes('bim-landmarks'))
  assert.equal(
    gate['timeout-minutes'],
    jobs['bim-performance']['timeout-minutes']
  )
  assert.match(gate.strategy.matrix.model, /needs.scope.outputs.bim_landmarks/)
  assert.ok(
    jobs.validate.steps.some((step) =>
      step.env?.LANDMARK_RESULT?.includes('needs.bim-landmarks.result')
    )
  )
})

test('manual BIM video remains opt-in and default creation stays covered by scheduled cases', () => {
  const manual = bim + '/e2e/creation-recording.spec.ts'
  const proof = bim + '/e2e/default-creation.spec.ts'

  assert.match(readFileSync(manual, 'utf8'), /MODEL_RECORD_CREATION/)
  const weekly = classify([], 'weekly').executionPlan.checks.e2e.bimBrowser

  assert.equal(weekly.files.filter((file) => file === proof).length, 1)
  assert.ok(!weekly.files.includes(manual))
})

test('BIM parallel browser groups preserve every selected file and leave other workspaces intact', async () => {
  const { partitionBimBrowser } = await import('../ci-cadence.mjs')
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
  const { jobs } = workflow('main')

  assert.ok(jobs.validate.needs.includes('bim-browser'))
  assert.equal(jobs['bim-browser'].strategy['fail-fast'], false)
  assert.match(jobs['bim-browser'].strategy.matrix.shard, /bim_browser_shards/)
  assert.ok(
    jobs.validate.steps.some((step) =>
      step.run?.includes('browser-shards.mjs verify')
    )
  )
})

test('BIM parallel reports require each case exactly once on the selected revision', async () => {
  const { verifyShards, casesIn } =
    await import('../../apps/asyra-bim/scripts/browser-reports.mjs')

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
    await import('../../apps/asyra-bim/scripts/browser-reports.mjs')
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
    await import('../../apps/asyra-bim/scripts/browser-reports.mjs')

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
  const { partitionBimBrowser } = await import('../ci-cadence.mjs')
  const { browserParts } =
    await import('../../apps/asyra-bim/scripts/browser-reports.mjs')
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
  const inventory = Array.from({ length: 298 }, (_, index) => ({
    fullModel: index < 15
  }))
  const workers = plan.shards.map((shard) =>
    browserParts(inventory, plan.shards.length, shard)
  )
  const individual = workers.flat().filter((p) => !p.fullModel)

  assert.equal(individual.length, 283)
  assert.ok(individual.every((part) => part.total === 283))
  assert.ok(workers.every((worker) => worker.length <= 12))
  assert.ok(
    workers.every(
      (worker) => !worker.some((p) => p.fullModel) || worker.length === 1
    )
  )
  assert.equal(workflow('main').jobs['bim-browser'].strategy['max-parallel'], 4)
})

test('BIM parallel browser workers verify presentation before running any selected case', async () => {
  const jobs = workflow('main').jobs
  const command = jobs['bim-browser'].steps.find((step) =>
    step.run?.includes('browser-shards.mjs run')
  ).run

  assert.match(
    command,
    /xvfb-run[\s\S]*scripts\/playwright-display\.ts[\s\S]*browser-shards\.mjs run/
  )
  assert.equal(jobs['bim-browser']['timeout-minutes'], 30)
})

test('reusable workflows never default missing selections to all suites or full cadence', () => {
  const ci = workflow('main')
  const e2e = workflow('e2e')

  for (const input of [
    ci.on.workflow_call.inputs.cadence,
    e2e.on.workflow_call.inputs.selected_suites
  ]) {
    assert.equal(input.required, true)
    assert.equal(input.default, undefined)
  }

  for (const job of Object.values(e2e.jobs)) {
    assert.match(job.if, /fromJSON\(inputs\.selected_suites\)/)
    assert.doesNotMatch(job.if, /selected_suites \|\|/)
  }

  assert.match(ci.env.CI_CADENCE, /github.event_name == 'pull_request'/)
})

test('change events cannot inherit scheduled coverage or a label override', async () => {
  const { workflowCadence } = await import('../ci-cadence.mjs')
  const pr = { GITHUB_EVENT_NAME: 'pull_request', CI_CADENCE: 'change' }

  assert.throws(() => workflowCadence({ ...pr, GITHUB_EVENT_NAME: 'schedule' }))

  assert.equal(workflowCadence(pr), 'change')
  assert.equal(
    workflowCadence({ ...pr, CI_SCOPE_FULL_VALIDATION: 'true' }),
    'change'
  )
  for (const cadence of ['daily', 'weekly', 'release', 'full']) {
    for (const event of ['push', 'pull_request']) {
      assert.throws(() =>
        workflowCadence({ GITHUB_EVENT_NAME: event, CI_CADENCE: cadence })
      )
    }

    assert.equal(
      workflowCadence({
        GITHUB_EVENT_NAME: 'workflow_dispatch',
        CI_CADENCE: cadence
      }),
      cadence
    )
  }

  assert.throws(() =>
    workflowCadence({
      ...pr,
      GITHUB_EVENT_NAME: 'push',
      CI_SCOPE_FULL_VALIDATION: 'true'
    })
  )
  assert.throws(() =>
    workflowCadence({ GITHUB_EVENT_NAME: 'schedule', CI_CADENCE: '' })
  )
})

test('a BIM change cannot promote a stale full selection to scheduled browser shards', async () => {
  const { partitionBimBrowser } = await import('../ci-cadence.mjs')
  const matrix = [
    { directory: bim, e2eSelection: { mode: 'full', inputs: [] } }
  ]

  assert.throws(() => partitionBimBrowser(matrix, 'change'))
  assert.throws(() => partitionBimBrowser(matrix))
})

test('BIM Playwright config and both CI producers require literal nonempty spec lists', async () => {
  const source = (file) => readFileSync(bim + '/' + file, 'utf8')

  for (const file of [
    'playwright.ci.config.ts',
    'scripts/browser-shards.mjs',
    'scripts/browser-batches.mjs'
  ]) {
    assert.match(source(file), /selectedBrowserFiles\(/, file)
  }

  assert.match(
    source('scripts/run-e2e-ci.mjs'),
    /browserInvocations\(process\.argv/
  )
  const { selectedBrowserFiles } =
    await import('../../apps/asyra-bim/playwright-selection.ts')
  const file = 'e2e/selection.spec.ts'

  assert.deepEqual(selectedBrowserFiles([bim + '/' + file]), [file])
  for (const inputs of [
    undefined,
    null,
    [],
    {},
    ['**/*.spec.ts'],
    ['e2e/../' + file],
    ['e2e/missing-proof.spec.ts'],
    ['--list'],
    [null],
    [file, bim + '/' + file]
  ]) {
    assert.throws(() => selectedBrowserFiles(inputs), /BIM browser selection/)
  }
})

test('local browser ownership follows helpers, runtime configurations and isolated metadata', () => {
  for (const [dir, file, proof] of [
    [
      'asyra-design',
      'e2e/gradient-test-utils.ts',
      'gradient-fill-handles.spec.ts'
    ],
    ['asyra-design', 'src/features/pen-tool/index.ts', 'pen-tool.spec.ts'],
    [
      'asyra-design',
      'test-data/knowledge-evaluation/capture-lifecycle.mjs',
      'local-ai-provider.spec.ts'
    ],
    ['asyra-sim', 'e2e/playback-observer.ts', 'playback-continuity.spec.ts'],
    [
      'asyra-sim',
      'e2e/fixtures/missing-method-project.json',
      'pilot-recovery.spec.ts'
    ],
    ['asyra-whiteboard', 'server/rooms.ts', 'collaboration.spec.ts'],
    ['asyra-fieldscope', 'e2e/panel-test-helper.ts', 'panels.spec.ts'],
    ['asyra-framework-site', 'tsconfig.json', 'entry-routing.spec.ts']
  ]) {
    const owner = 'apps/' + dir
    const result = classify([owner + '/' + file])

    assert.deepEqual(result.unknownPaths, [], file)
    const files =
      dir === 'asyra-design'
        ? result.executionPlan.checks.e2e.functionalFiles
        : workspace(result, owner).e2eSelection.inputs

    assert.ok(
      files.some((f) => f.endsWith('/' + proof)),
      file
    )
    assert.ok(files.length < 5, file)
  }

  for (const file of [
    'packages/core/LICENSE',
    'packages/core/test-setup.ts',
    'packages/reactive-events/scripts/tsconfig.json',
    'apps/asyra-design/.gitignore',
    'apps/asyra-design/tsconfig.ai-source-tests.json'
  ]) {
    const result = classify([file])

    assert.deepEqual(result.unknownPaths, [], file)
    assert.deepEqual(result.executionPlan.checks.e2e.selected, [], file)
    assert.ok(
      result.workspaceMatrix.every(
        (w) => w.e2eSelection.mode === 'not-selected'
      ),
      file
    )
  }
})
