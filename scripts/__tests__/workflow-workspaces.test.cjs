/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test')
const { planRevision } = require('../ci/revision-impact.cjs')
const assert = require('node:assert/strict')
const { aggregate } = require('../ci/workflow-results.cjs')
const { createHash } = require('node:crypto')
const {
  identity,
  workspaceEntry,
  makeScope,
  envelopes,
  checkResultsFor,
  workspaceResult,
  assess
} = require('./workflow-fixtures.cjs')

test('dynamic workspace matrix requires exact run-bound build and test evidence', () => {
  const workspace = workspaceEntry(
    '@fixture/unnamed-consumer',
    'apps/unnamed-consumer'
  )
  const scope = makeScope({ workspaceMatrix: [workspace], e2eSuites: [] })

  const record = (buildStatus = 'success', testStatus = 'success') =>
    workspaceResult(workspace, scope, {
      buildStatus,
      testStatus,
      status:
        buildStatus === 'failure' || testStatus === 'failure'
          ? 'failed'
          : 'success',
      taskSequence:
        buildStatus === 'failure'
          ? [workspace.lintTask, workspace.buildTask]
          : [workspace.lintTask, workspace.buildTask, workspace.testTask]
    })

  const jobs = {
    cadence: 'change',
    validate: 'success',
    sourceChecks: 'success',
    e2e: 'skipped',
    designSelected: 'false',
    executionPlan: scope.executionPlan,
    selectedCheckResults: checkResultsFor(scope),
    frameworkDeclarationResult: 'skipped',
    e2eSuiteResults: {
      collaboration: 'skipped',
      functional: 'skipped',
      'render-contracts': 'skipped'
    },
    productionArtifacts: 'skipped',
    securityAudit: 'skipped',
    dependencyValidation: 'skipped',
    turboValidation: 'skipped',
    createAppReadiness: 'skipped',
    designForwarder: 'success',
    collaborationForwarder: 'success',
    workspaceValidation: 'success',
    workspaceResults: [record()]
  }

  assert.equal(aggregate([], identity, jobs, scope).status, 'passed')
  const { digestSelection } = require('../ci/validation-parity.cjs')
  const { workspaceProof } = require('../ci/workspace-reuse.cjs')
  const previous = {
    ...identity,
    head: '7'.repeat(40),
    integration: '8'.repeat(40),
    run: '121'
  }
  const proof = workspaceProof(
    { ...scope, identity: previous },
    [{ ...record(), environment: 'worker' }],
    null,
    'worker'
  )
  const history = {
    identity: previous,
    environment: 'worker',
    workspaces: proof,
    changes: ['scripts/__tests__/workflow-cli.test.cjs'],
    selection: { [workspace.directory]: digestSelection(workspace) }
  }

  const reuse = (patch = {}, overrides = {}) =>
    aggregate(
      [],
      identity,
      {
        ...jobs,
        workspaceValidation: 'skipped',
        workspaceResults: [],
        ...overrides
      },
      { ...scope, checkHistory: planRevision(scope, { ...history, ...patch }) }
    )

  const warm = reuse()

  assert.equal(warm.status, 'passed', warm.blockers.join(', '))
  assert.deepEqual(warm.jobs.workspaces.reused, [workspace.name])
  assert.equal(warm.jobs.workspaces.results[0].origin, previous.run)
  for (const patch of [
    { selection: {} },
    { environment: 'other' },
    { workspaces: null },
    { workspaces: { ...proof, results: [...proof.results, ...proof.results] } },
    {
      workspaces: {
        ...proof,
        results: [{ ...proof.results[0], status: 'failed' }]
      }
    },
    { changes: [workspace.directory + '/src/index.ts'] },
    { changes: ['yarn.lock'] }
  ]) {
    assert.notEqual(reuse(patch).status, 'passed')
  }

  for (const overrides of [
    { workspaceValidation: 'success' },
    { workspaceValidation: 'failure' },
    { workspaceResults: [record()] },
    { buildResult: 'success' }
  ]) {
    assert.notEqual(reuse({}, overrides).status, 'passed')
  }

  const omittedMatrixScope = {
    ...scope,
    relationshipMap: {
      ...scope.relationshipMap,
      workspaceMatrix: []
    }
  }

  assert.equal(
    aggregate(
      [],
      identity,
      {
        ...jobs,
        workspaceValidation: 'skipped',
        workspaceResults: []
      },
      omittedMatrixScope
    ).status,
    'unverified'
  )
  assert.equal(
    aggregate([], identity, { ...jobs, workspaceResults: [] }, scope).status,
    'unverified'
  )
  assert.equal(
    aggregate(
      [],
      identity,
      {
        ...jobs,
        workspaceResults: [
          { ...record(), relationshipMapDigest: '0'.repeat(64) }
        ]
      },
      scope
    ).status,
    'unverified'
  )
  assert.equal(
    aggregate(
      [],
      identity,
      {
        ...jobs,
        workspaceResults: [
          {
            ...record(),
            taskSequence: [workspace.testTask, workspace.buildTask]
          }
        ]
      },
      scope
    ).status,
    'unverified'
  )
  assert.equal(
    aggregate(
      [],
      identity,
      { ...jobs, workspaceResults: [record(), record()] },
      scope
    ).status,
    'unverified'
  )
  assert.equal(
    aggregate(
      [],
      identity,
      { ...jobs, workspaceResults: [record('failure', 'skipped')] },
      scope
    ).status,
    'failed'
  )
  assert.equal(
    aggregate(
      [],
      identity,
      { ...jobs, workspaceResults: [record('success', 'failure')] },
      scope
    ).status,
    'failed'
  )
  assert.equal(
    aggregate(
      [],
      identity,
      {
        ...jobs,
        workspaceValidation: 'skipped',
        workspaceResults: [record()]
      },
      scope
    ).status,
    'unverified'
  )
})

test('selected workspace E2E owners require one passing run and reject zero tests', () => {
  const workspace = workspaceEntry('@asyra/starter-app', 'apps/starter-app')

  workspace.e2eTask = 'test:e2e:ci'
  workspace.e2eSelection = {
    mode: 'related',
    inputs: ['apps/starter-app/e2e/starter-app.spec.ts'],
    runner: { command: 'playwright' },
    reason: 'daily'
  }
  const scope = makeScope({ workspaceMatrix: [workspace], e2eSuites: [] })
  const record = workspaceResult(workspace, scope)
  const jobs = { workspaceValidation: 'success', workspaceResults: [record] }
  const result = assess(envelopes(), jobs, scope)

  assert.equal(result.status, 'passed', result.blockers.join(', '))

  for (const status of ['missing', 'not-selected', 'failed', 'zero-tests']) {
    const failed = workspaceResult(workspace, scope, {
      e2eStatus: status,
      e2eResult: { ...record.e2eResult, testCount: 0, passedCount: 0 }
    })

    assert.notEqual(
      assess(envelopes(), { ...jobs, workspaceResults: [failed] }, scope)
        .status,
      'passed',
      status
    )
  }

  for (const invalid of [
    { e2eStatus: 'passed', e2eResult: undefined },
    { e2eStatus: 'passed', e2eTask: null },
    {
      e2eStatus: 'passed',
      e2eSelection: { mode: 'not-selected', inputs: [], reason: 'stale' }
    },
    {
      e2eStatus: 'passed',
      e2eResult: {
        mode: 'full',
        inputs: [],
        reportDigest: 'a'.repeat(64),
        testCount: 0,
        passedCount: 0,
        failedCount: 0
      }
    }
  ]) {
    assert.notEqual(
      assess(
        envelopes(),
        {
          ...jobs,
          workspaceResults: [workspaceResult(workspace, scope, invalid)]
        },
        scope
      ).status,
      'passed',
      JSON.stringify(invalid)
    )
  }
})

test('a scheduled run cannot double-count an artifact or delegate an unregistered app', () => {
  for (const [postMergeApps, pass] of [
    [[], true],
    [['asyra-design'], true],
    [['asyra-bim'], false],
    [['missing'], false],
    [['asyra-design', 'asyra-design'], false],
    [null, false]
  ]) {
    const selected = makeScope({
      workspaceMatrix: [],
      e2eSuites: [],
      productionApps: ['asyra-bim'],
      postMergeApps
    })
    const result = assess(
      envelopes(),
      { workspaceValidation: 'skipped', productionArtifacts: 'success' },
      selected
    )

    assert.equal(
      result.status === 'passed',
      pass,
      JSON.stringify({ postMergeApps, blockers: result.blockers })
    )
  }
})

test('production artifact admission rejects unknown or duplicated producer identities', () => {
  for (const productionApps of [['unknown'], ['asyra-bim', 'asyra-bim']]) {
    const selected = makeScope({
      workspaceMatrix: [],
      e2eSuites: [],
      productionApps
    })

    assert.notEqual(
      assess(
        envelopes(),
        { workspaceValidation: 'skipped', productionArtifacts: 'success' },
        selected
      ).status,
      'passed'
    )
  }
})

for (const guard of [
  'securityAudit',
  'dependencyValidation',
  'turboValidation'
]) {
  test(`${guard} must succeed when selected and must stay skipped when unselected`, () => {
    const selected = makeScope({ workspaceMatrix: [], e2eSuites: [] })

    selected.executionPlan.checks[guard] = {
      mode: 'full',
      inputs: ['yarn.lock']
    }
    selected.relationshipMapDigest = createHash('sha256')
      .update(JSON.stringify(selected.relationshipMap))
      .digest('hex')
    const jobs = { workspaceValidation: 'skipped', [guard]: 'success' }

    assert.equal(assess(envelopes(), jobs, selected).status, 'passed')
    for (const result of [undefined, 'skipped', 'failure', 'cancelled']) {
      assert.notEqual(
        assess(envelopes(), { ...jobs, [guard]: result }, selected).status,
        'passed'
      )
    }

    const unselected = makeScope({ workspaceMatrix: [], e2eSuites: [] })

    assert.notEqual(assess(envelopes(), jobs, unselected).status, 'passed')
  })
}

test('exact supervised file selections require the same executed files at aggregation', () => {
  const entry = workspaceEntry(
    '@asyra/asyra-fieldscope',
    'apps/asyra-fieldscope',
    'react:build'
  )

  entry.testSelection = {
    mode: 'files',
    inputs: ['src/ui/__tests__/workbench.test.tsx'],
    reason: 'source-graph',
    runner: { command: 'test:affected' }
  }
  const scope = makeScope({ workspaceMatrix: [entry], e2eSuites: [] })
  const record = workspaceResult(entry, scope)
  const result = assess([], { workspaceResults: [record] }, scope)

  assert.equal(result.status, 'passed', JSON.stringify(result.blockers))
  record.testResult.inputs = []
  assert.notEqual(
    assess([], { workspaceResults: [record] }, scope).status,
    'passed'
  )
})

test('positional supervised file selections preserve exact aggregate evidence', () => {
  const entry = workspaceEntry(
    '@asyra/asyra-sim',
    'apps/asyra-sim',
    'react:build'
  )

  entry.testSelection = {
    mode: 'files',
    inputs: ['src/render-app/__tests__/spatial-layer.test.ts'],
    reason: 'source-graph',
    runner: { command: 'test:ci', argumentStyle: 'positional' }
  }
  const scope = makeScope({ workspaceMatrix: [entry], e2eSuites: [] })
  const record = workspaceResult(entry, scope)

  assert.equal(
    assess([], { workspaceResults: [record] }, scope).status,
    'passed'
  )
  record.testResult.inputs = []
  assert.notEqual(
    assess([], { workspaceResults: [record] }, scope).status,
    'passed'
  )
})

test('related browser receipts require the exact observed file inventory and cannot promote a daily selection to full', () => {
  const workspace = workspaceEntry('@asyra/starter-app', 'apps/starter-app')

  workspace.e2eTask = 'test:e2e:ci'
  workspace.e2eSelection = {
    mode: 'related',
    inputs: ['apps/starter-app/e2e/starter-app.spec.ts'],
    runner: { command: 'playwright' },
    reason: 'source contract'
  }

  function result(extra) {
    const scope = makeScope({ workspaceMatrix: [workspace], e2eSuites: [] })
    const record = workspaceResult(workspace, scope)

    Object.assign(record.e2eResult, extra)

    return assess(
      envelopes(),
      { workspaceValidation: 'success', workspaceResults: [record] },
      scope
    ).status
  }

  const exact = {
    observed: ['starter-app.spec.ts'],
    caseCount: 1,
    caseDigest: 'a'.repeat(64)
  }

  assert.equal(result(exact), 'passed')
  assert.notEqual(result({ ...exact, status: 'failed' }), 'passed')
  for (const observed of [
    [],
    ['bar.spec.ts'],
    ['starter-app.spec.ts', 'extra.spec.ts']
  ]) {
    assert.notEqual(result({ ...exact, observed }), 'passed')
  }

  assert.notEqual(result({ ...exact, caseDigest: null }), 'passed')
  workspace.e2eSelection.inputs = ['apps/starter-app/e2e/camera-flight.spec.ts']
  assert.notEqual(
    result({ ...exact, observed: ['camera-flight.spec.ts'] }),
    'passed'
  )
  workspace.e2eSelection = { mode: 'full', inputs: [], reason: 'unexpected' }
  assert.notEqual(result({}), 'passed')
})
