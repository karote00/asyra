/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test')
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
    validate: 'success',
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
  const workspace = workspaceEntry('@fixture/e2e-owner', 'apps/e2e-owner')

  workspace.e2eTask = 'test:e2e:ci'
  workspace.e2eSelection = {
    mode: 'full',
    inputs: [],
    reason: 'affected E2E owner'
  }
  const scope = makeScope({
    workspaceMatrix: [workspace],
    e2eSuites: [],
    cadence: 'daily'
  })
  const jobs = {
    workspaceValidation: 'success',
    workspaceResults: [
      workspaceResult(workspace, scope, {
        e2eStatus: 'zero-tests',
        e2eResult: { status: 'zero-tests', testCount: 0 }
      })
    ]
  }

  assert.notEqual(assess(envelopes(), jobs, scope).status, 'passed')
  assert.equal(
    assess(
      envelopes(),
      {
        ...jobs,
        workspaceResults: [
          workspaceResult(workspace, scope, {
            e2eStatus: 'passed',
            e2eResult: {
              mode: 'full',
              inputs: [],
              reportDigest: 'a'.repeat(64),
              testCount: 1,
              passedCount: 1,
              failedCount: 0
            }
          })
        ]
      },
      scope
    ).status,
    'passed',
    assess(
      envelopes(),
      {
        ...jobs,
        workspaceResults: [
          workspaceResult(workspace, scope, {
            e2eStatus: 'passed',
            e2eResult: {
              mode: 'full',
              inputs: [],
              reportDigest: 'a'.repeat(64),
              testCount: 1,
              passedCount: 1,
              failedCount: 0
            }
          })
        ]
      },
      scope
    ).blockers.join('; ')
  )
  for (const result of ['missing', 'not-selected', 'failed']) {
    assert.notEqual(
      assess(
        envelopes(),
        {
          ...jobs,
          workspaceResults: [
            workspaceResult(workspace, scope, {
              e2eStatus: result,
              ...(result === 'missing'
                ? {}
                : {
                    e2eResult: {
                      mode: 'full',
                      inputs: [],
                      reportDigest: 'a'.repeat(64),
                      testCount: result === 'passed' ? 1 : 0,
                      passedCount: result === 'passed' ? 1 : 0,
                      failedCount: result === 'failed' ? 1 : 0
                    }
                  })
            })
          ]
        },
        scope
      ).status,
      'passed',
      result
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

test('related browser receipts require the exact observed file inventory and cannot promote a change to full', () => {
  const workspace = workspaceEntry('@fixture/e2e-owner', 'apps/e2e-owner')

  workspace.e2eTask = 'test:e2e:ci'
  workspace.e2eSelection = {
    mode: 'related',
    inputs: ['apps/e2e-owner/e2e/foo.spec.ts'],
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
    observed: ['foo.spec.ts'],
    caseCount: 1,
    caseDigest: 'a'.repeat(64)
  }

  assert.equal(result(exact), 'passed')
  for (const observed of [
    [],
    ['bar.spec.ts'],
    ['foo.spec.ts', 'extra.spec.ts']
  ]) {
    assert.notEqual(result({ ...exact, observed }), 'passed')
  }

  assert.notEqual(result({ ...exact, caseDigest: null }), 'passed')
  workspace.e2eSelection = { mode: 'full', inputs: [], reason: 'unexpected' }
  assert.notEqual(result({}), 'passed')
})
