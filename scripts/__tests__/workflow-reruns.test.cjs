/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { collect } = require('../ci/workflow-results.cjs')
const {
  identity,
  designScopeEvidence,
  report,
  envelopes,
  checkResultsFor,
  workspaceResult,
  assess
} = require('./workflow-fixtures.cjs')

test('partial reruns reuse successful receipts from the same source and selection', () => {
  const scope = structuredClone(designScopeEvidence)
  const workspaceResults = scope.relationshipMap.workspaceMatrix.map(
    (entry, index) =>
      workspaceResult(entry, scope, {
        identity: { ...identity, attempt: index ? '1' : '2' }
      })
  )
  const result = assess(envelopes(), { workspaceResults }, scope, {
    ...identity,
    attempt: '3'
  })

  assert.equal(result.status, 'passed', result.blockers.join('; '))
  assert.equal(result.identity.attempt, '3')
  assert.equal(scope.identity.attempt, '1')
  assert.equal(workspaceResults[0].identity.attempt, '2')
})

test('earlier successes cannot override latest failed or incomplete dependencies', () => {
  const current = { ...identity, attempt: '3' }

  for (const producer of [
    'validate',
    'workspaceValidation',
    'e2e',
    'designForwarder',
    'collaborationForwarder'
  ]) {
    for (const outcome of ['failure', 'cancelled', 'skipped', '']) {
      const result = assess(
        envelopes(),
        { [producer]: outcome },
        designScopeEvidence,
        current
      )

      assert.notEqual(result.status, 'passed', `${producer}: ${outcome}`)
    }
  }

  const cases = envelopes()

  cases[0] = collect(report([0]), 'design', { ...identity, attempt: '2' })
  cases[0].cases[0].observations[0].results = ['failed']
  assert.equal(assess(cases, {}, designScopeEvidence, current).status, 'failed')
})

test('partial reruns reject foreign source, future attempts and changed selection evidence', () => {
  const current = { ...identity, attempt: '3' }
  const incompatibleIdentity = {
    repository: 'other/repo',
    base: 'd'.repeat(40),
    head: 'd'.repeat(40),
    integration: 'd'.repeat(40),
    run: '456'
  }

  for (const [key, value] of Object.entries(incompatibleIdentity)) {
    const scope = structuredClone(designScopeEvidence)

    scope.identity[key] = value
    assert.notEqual(
      assess(envelopes(), {}, scope, current).status,
      'passed',
      key
    )
  }

  for (const attempt of [
    '4',
    '0',
    '-1',
    '1.5',
    'NaN',
    '',
    'local',
    '9007199254740992'
  ]) {
    const scope = structuredClone(designScopeEvidence)

    scope.identity.attempt = attempt
    assert.notEqual(
      assess(envelopes(), {}, scope, current).status,
      'passed',
      attempt
    )
  }

  const scope = structuredClone(designScopeEvidence)
  const checks = checkResultsFor(scope)

  checks.executionPlanDigest = 'f'.repeat(64)
  assert.notEqual(
    assess(envelopes(), { selectedCheckResults: checks }, scope, current)
      .status,
    'passed'
  )
  const workspaces = scope.relationshipMap.workspaceMatrix.map((entry) =>
    workspaceResult(entry, scope)
  )

  workspaces[0].relationshipMapDigest = 'f'.repeat(64)
  assert.notEqual(
    assess(envelopes(), { workspaceResults: workspaces }, scope, current)
      .status,
    'passed'
  )
})

test('each reused producer still rejects incompatible execution identities', () => {
  const current = { ...identity, attempt: '3' }

  for (const changed of [
    { attempt: '4' },
    { run: 'another-run' },
    { head: 'e'.repeat(40) },
    { attempt: 'local' }
  ]) {
    const evidence = envelopes()

    evidence[0].identity = { ...identity, ...changed }
    assert.notEqual(
      assess(evidence, {}, designScopeEvidence, current).status,
      'passed'
    )
    const selectedCheckResults = checkResultsFor(designScopeEvidence)

    selectedCheckResults.identity = { ...identity, ...changed }
    assert.notEqual(
      assess(
        envelopes(),
        { selectedCheckResults },
        designScopeEvidence,
        current
      ).status,
      'passed'
    )
    const workspaceResults =
      designScopeEvidence.relationshipMap.workspaceMatrix.map((entry) =>
        workspaceResult(entry, designScopeEvidence, {
          identity: { ...identity, ...changed }
        })
      )

    assert.notEqual(
      assess(envelopes(), { workspaceResults }, designScopeEvidence, current)
        .status,
      'passed'
    )
  }
})

test('local evidence stays local and never enters a GitHub rerun', () => {
  const local = { ...identity, run: 'local', attempt: 'local' }
  const scope = structuredClone(designScopeEvidence)

  scope.identity = local
  const receipts = [
    collect(report([0]), 'design', local),
    collect(report([1, 2]), 'collaboration', local)
  ]

  assert.equal(assess(receipts, {}, scope, local).status, 'passed')
  assert.notEqual(
    assess(receipts, {}, scope, { ...identity, attempt: '2' }).status,
    'passed'
  )
})
test('isolated check artifacts survive only successful same-run partial retries', () => {
  const { collectChecks } = require('../ci/check-receipts.cjs')
  const { sourceChecks } = require('../ci/ci-script-selection.cjs')
  const scope = structuredClone(designScopeEvidence)
  const current = { ...identity, attempt: '3' }
  const all = checkResultsFor(scope)
  const reports = sourceChecks(scope.relationshipMap.executionPlan).map(
    ({ name }, index) => ({
      ...all,
      identity: { ...identity, attempt: String(index + 1) },
      checks: { [name]: { ...all.checks[name], durationMs: 1 } }
    })
  )

  assert.deepEqual(collectChecks(scope, current, reports).identity, current)
  for (const attempt of ['4', '0', 'unknown']) {
    const stale = structuredClone(reports)

    stale[0].identity.attempt = attempt
    assert.throws(() => collectChecks(scope, current, stale))
  }

  for (const status of ['failure', 'cancelled', 'skipped', '']) {
    assert.notEqual(
      assess(envelopes(), { sourceChecks: status }, scope, current).status,
      'passed'
    )
  }
})
