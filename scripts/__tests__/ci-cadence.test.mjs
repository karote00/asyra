import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import yaml from 'js-yaml'
import { checkHardwareRouting } from './ci-hardware.cases.mjs'
import { functionalFilters, verifyFunctionalReport } from '../ci-cadence.mjs'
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
    { cadence }
  )

const workspace = (result, directory) =>
  result.workspaceMatrix.find((w) => w.directory === directory)

const bim = 'apps/asyra-bim'
const spatial = 'packages/preset/src/spatial/three-engine.ts'

const workflow = (name) =>
  yaml.load(readFileSync('.github/workflows/' + name + '.yml', 'utf8'))

test('a BIM UI change requires browser smoke and static reopen without unrelated workspaces', () => {
  const result = classify([bim + '/src/ui/studio.ts'])

  assert.equal(result.workspaceMatrix.length, 1)
  const item = workspace(result, bim)

  assert.equal(item.e2eTask, 'test:e2e:ci')
  assert.equal(item.e2eSelection.mode, 'related')
  assert.ok(
    item.e2eSelection.inputs.includes(bim + '/e2e/component-creation.spec.ts')
  )
  assert.deepEqual(result.relationshipMap.productionApps, ['asyra-bim'])
  assert.equal(result.executionPlan.checks.productionArtifacts.bim, 'smoke')
  const tree = classify([bim + '/src/ui/tree-pointer.ts'])

  assert.ok(
    workspace(tree, bim).e2eSelection.inputs.includes(
      bim + '/e2e/tree-pointer.spec.ts'
    )
  )
  const spec = bim + '/e2e/selection.spec.ts'

  assert.deepEqual(workspace(classify([spec]), bim).e2eSelection.inputs, [spec])
  assert.equal(
    classify([bim + '/src/demos/landmarks.ts']).executionPlan.checks
      .productionArtifacts.bim,
    'landmarks'
  )
})

test('isolated 3D code keeps affected build and render consumers without unrelated Design journeys', () => {
  const result = classify([spatial])

  assert.ok(workspace(result, 'packages/preset'))
  assert.ok(workspace(result, 'apps/asyra-design'))
  assert.deepEqual(result.executionPlan.checks.e2e.selected, [
    'render-contracts'
  ])
  for (const app of ['asyra-sim', 'asyra-fieldscope', 'asyra-bim']) {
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

  assert.ok(deleted.executionPlan.checks.e2e.selected.includes('functional'))
  const mixed = classify([
    spatial,
    'apps/asyra-design/src/collaboration/publication-outbox.ts'
  ])

  assert.ok(mixed.executionPlan.checks.e2e.selected.includes('collaboration'))
})

test('Design runtime mapping includes interaction proofs in CI and local plan and expands missing coverage', () => {
  const result = classify([
    'apps/asyra-design/src/collaboration/publication-outbox.ts'
  ])
  const checks = result.executionPlan.checks

  assert.ok(checks.e2e.selected.includes('collaboration'))
  assert.ok(checks.e2e.functionalFiles.includes('e2e/delete-element.spec.ts'))
  const plan = readValidationPlan(result)
  const args = plan.e2eSuites.find((s) => s.id === 'functional').command.args

  for (const file of checks.e2e.functionalFiles) {
    assert.ok(args.includes(file))
  }

  const edited = classify(['apps/asyra-design/e2e/fill-patch.spec.ts'])

  assert.ok(
    edited.executionPlan.checks.e2e.functionalFiles.includes(
      'e2e/fill-patch.spec.ts'
    )
  )
  const unknown = classify(['apps/asyra-design/src/new-unknown-owner.ts'])

  assert.deepEqual(unknown.executionPlan.checks.e2e.functionalFiles, [])
  assert.ok(unknown.executionPlan.checks.e2e.selected.includes('functional'))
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
    assert.deepEqual(result.executionPlan.checks.e2e.bimLandmarks, [
      'taipei',
      'bridge'
    ])
    assert.ok(workspace(result, 'packages/preset'))
    assert.ok(workspace(result, 'sdk/design'))
    assert.equal(
      workspace(result, 'apps/asyra-fieldscope').e2eSelection.mode,
      'full'
    )
    assert.equal(
      result.executionPlan.checks.productionArtifacts.bim,
      'landmarks'
    )
    assert.ok(result.executionPlan.checks.e2e.selected.includes('functional'))
    assert.deepEqual(result.executionPlan.checks.e2e.functionalFiles, [])
  }

  for (const result of [weekly, release]) {
    assert.ok(workspace(result, 'packages/factory'))
    assert.equal(result.executionPlan.mode, 'full')
    assert.equal(workspace(result, bim).e2eSelection.mode, 'full')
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
  assert.ok(main.jobs.validate.needs.includes('production-artifact-tests'))
})

test('functional filters reject command flags and missing or unexecuted selections', () => {
  for (const input of ['null', '{}', '["--list"]', '["e2e/../x.spec.ts"]']) {
    assert.throws(() => functionalFilters(input))
  }

  const report = {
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

test('BIM drag changes keep presentation on hardware and exercise movement in ordinary CI', () => {
  const hardware = bim + '/e2e/multi-drag-performance.spec.ts'
  const handoff = bim + '/e2e/position-handoff-work.spec.ts'
  const other = bim + '/e2e/depth.spec.ts'

  for (const inputs of [
    [hardware],
    [other, hardware, handoff],
    [hardware, bim + '/src/ui/studio.ts']
  ]) {
    const selection = workspace(classify(inputs), bim).e2eSelection

    assert.equal(selection.mode, 'related')
    assert.equal(selection.inputs.includes(hardware), false)
    assert.deepEqual(
      selection.inputs.filter((file) => file === handoff),
      [handoff]
    )
    if (inputs.includes(other)) {
      assert.ok(selection.inputs.includes(other))
    }
  }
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
  assert.ok(workflow('main').jobs.validate.needs.includes('bim-performance'))
})

test('BIM browser batches partition the maintained inventory and isolate model loads from ordinary UI smoke', async () => {
  const { browserBatches } =
    await import('../../apps/asyra-bim/scripts/run-e2e-ci.mjs')
  const policy = JSON.parse(
    readFileSync('scripts/ci-relationships.json', 'utf8')
  ).browserCadence
  const expected = [
    ...policy.bimSmoke,
    ...policy.bimDaily,
    ...policy.bimLarge
  ].map((name) => 'e2e/' + name + '.spec.ts')
  const all = browserBatches([])

  assert.deepEqual(all.flat().sort(), expected.sort())
  assert.equal(new Set(expected).size, expected.length)
  for (const file of expected) {
    assert.ok(readFileSync(bim + '/' + file, 'utf8').length > 0)
  }

  for (const name of policy.bimSmoke) {
    assert.doesNotMatch(
      readFileSync(bim + '/e2e/' + name + '.spec.ts', 'utf8'),
      /#taipei|#bridge/
    )
  }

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
    await import('../../apps/asyra-bim/scripts/run-e2e-ci.mjs')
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
    await import('../../apps/asyra-bim/scripts/run-e2e-ci.mjs')
  const file = bim + '/e2e/instance-editing.spec.ts'
  const own = classify([file])
  const mixed = classify([file, bim + '/src/ui/studio.ts'])

  assert.deepEqual(own.executionPlan.checks.e2e.bimLandmarks, [
    'taipei',
    'bridge'
  ])
  assert.equal(workspace(own, bim).e2eSelection.mode, 'not-selected')
  assert.ok(!workspace(mixed, bim).e2eSelection.inputs.includes(file))
  assert.ok(
    workspace(mixed, bim).e2eSelection.inputs.includes(
      bim + '/e2e/selection.spec.ts'
    )
  )
  assert.deepEqual(
    classify([bim + '/src/ui/studio.ts']).executionPlan.checks.e2e.bimLandmarks,
    []
  )
  assert.deepEqual(
    classify([bim + '/src/demos/landmarks.ts']).executionPlan.checks.e2e
      .bimLandmarks,
    ['taipei', 'bridge']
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

test('manual BIM video changes select the automated creation proof once and retain other browser work', () => {
  const manual = bim + '/e2e/creation-recording.spec.ts'
  const proof = bim + '/e2e/default-creation.spec.ts'
  const other = bim + '/e2e/selection.spec.ts'

  assert.match(readFileSync(manual, 'utf8'), /MODEL_RECORD_CREATION/)
  assert.deepEqual(workspace(classify([manual]), bim).e2eSelection.inputs, [
    proof
  ])
  for (const files of [
    [manual, proof, other],
    [manual, bim + '/playwright.config.ts', other]
  ]) {
    const selection = workspace(classify(files), bim).e2eSelection

    assert.equal(selection.mode, 'related')
    assert.equal(selection.inputs.filter((file) => file === proof).length, 1)
    assert.ok(selection.inputs.includes(other))
    assert.ok(!selection.inputs.includes(manual))
  }
})
