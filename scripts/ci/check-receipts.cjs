/* eslint-disable @typescript-eslint/no-require-imports -- Shared by the workflow and local runner. */
const { isDeepStrictEqual: same } = require('node:util')
const {
  checkOwners,
  sourceChecks,
  matchesFileResults
} = require('./ci-script-selection.cjs')
const { validOutcome, reuseProof } = require('./check-reuse.cjs')
const { isSameRunEvidence } = require('./browser-results.cjs')
const { validRoutingReceipt, routingFiles } = require('./routing-contract.cjs')
const { digestSelection } = require('./validation-parity.cjs')

function envelope(scope, identity, checks) {
  return {
    version: 1,
    identity,
    relationshipMapDigest: scope.relationshipMapDigest,
    executionPlanDigest: digestSelection(scope.relationshipMap.executionPlan),
    checks
  }
}

function admittedIdentity(producer, current) {
  if (!producer || !current || Object.values(current).some((v) => !v)) {
    return false
  }

  return current.repository === 'local'
    ? same(producer, current)
    : isSameRunEvidence(producer, current)
}

function current(scope, identity, report) {
  return (
    !!report?.checks &&
    admittedIdentity(report.identity, identity) &&
    admittedIdentity(scope.identity, report.identity) &&
    same(report, envelope(scope, report.identity, report.checks))
  )
}

function validFileDelta(scope, proof, delta) {
  // Exclusions must be verified deletions in the same raw Git delta.
  return Boolean(
    delta &&
    matchesFileResults({ mode: 'files', inputs: proof.files }, delta) &&
    (delta.excludedFiles ?? []).every((file) =>
      scope.checkHistory.deleted?.includes(file)
    )
  )
}

// Keep cumulative coverage separate from the physical execution receipt.
// The same join is checked independently in the dependency-free collector.
function coverage(scope, name, delta) {
  const selection = scope.relationshipMap.executionPlan.checks[name]
  const before = scope.checkHistory.checks[name]
  const result = {
    mode: selection.mode,
    inputs: selection.inputs,
    status: 'passed'
  }

  if (name === 'repositoryScripts') {
    const known = new Set([
      ...before.executedTests,
      ...(delta?.executedTests ?? [])
    ])

    result.executedTests = selection.tests.filter((file) => known.has(file))
    const cases = delta?.routingCases ?? before.routingCases

    if (cases && selection.tests.includes(routingFiles[0])) {
      result.routingCases = cases
    }
  } else if (selection.mode === 'files') {
    const excluded = new Set(delta?.excludedFiles ?? [])
    const executed = new Set(delta?.executedFiles ?? [])
    const priorFiles = new Set(before.executedFiles)
    const priorExcluded = new Set(before.excludedFiles)

    result.executedFiles = selection.inputs.filter(
      (file) =>
        executed.has(file) || (!excluded.has(file) && priorFiles.has(file))
    )
    result.excludedFiles = selection.inputs.filter(
      (file) =>
        excluded.has(file) || (!executed.has(file) && priorExcluded.has(file))
    )
  } else if (name === 'lint') {
    result.executedFiles = before.executedFiles
  }

  return result
}

function matchesCoverage(scope, name, result) {
  const expected = coverage(scope, name, result.delta)

  return [
    'mode',
    'inputs',
    'status',
    'executedTests',
    'routingCases',
    'executedFiles',
    'excludedFiles'
  ].every((key) => same(result[key], expected[key]))
}

function validReceipt(scope, identity, report, name) {
  const plan = scope.relationshipMap.executionPlan

  if (
    !current(scope, identity, report) ||
    !same(Object.keys(report.checks), [name]) ||
    !sourceChecks(plan).some((x) => x.name === name)
  ) {
    return false
  }

  const result = report.checks[name]

  if (
    !Number.isSafeInteger(result?.durationMs) ||
    result.durationMs < 0 ||
    !validOutcome(name, plan.checks[name], result)
  ) {
    return false
  }

  const proof = reuseProof(scope, name, result.environment)

  if (
    !same(proof, result.reuse) ||
    (proof && !matchesCoverage(scope, name, result))
  ) {
    return false
  }

  if (proof?.kind === 'incremental') {
    if (!result.delta) {
      return false
    }

    if (name === 'repositoryScripts') {
      return (
        result.delta.status === 'passed' &&
        same(result.delta.executedTests, proof.files) &&
        validRoutingReceipt(proof.files, result.delta.routingCases)
      )
    }

    return validFileDelta(scope, proof, result.delta)
  }

  if (result.delta !== undefined) {
    return false
  }

  return true
}

function collectChecks(scope, identity, reports) {
  const plan = scope.relationshipMap.executionPlan
  const expected = sourceChecks(plan)

  if (!Array.isArray(reports) || reports.length !== expected.length) {
    throw new Error('Unexpected source result count')
  }

  const checks = {}

  for (const { name } of checkOwners) {
    const selection = plan.checks[name]

    if (selection.mode === 'not-selected') {
      checks[name] = {
        status: 'not-selected',
        mode: selection.mode,
        inputs: selection.inputs,
        reason: selection.reason
      }
      continue
    }

    const report = reports.find((r) => Object.hasOwn(r?.checks ?? {}, name))

    if (!validReceipt(scope, identity, report, name)) {
      throw new Error('Missing or invalid source check - ' + name)
    }

    checks[name] = report.checks[name]
  }

  return envelope(scope, identity, checks)
}

function validCheckResults(scope, identity, report) {
  const plan = scope.relationshipMap.executionPlan

  return (
    current(scope, identity, report) &&
    Object.keys(report.checks).length === checkOwners.length &&
    checkOwners.every(({ name }) =>
      validOutcome(name, plan.checks[name], report.checks[name])
    )
  )
}

module.exports = {
  coverage,
  validFileDelta,
  admittedIdentity,
  validCheckResults,
  validReceipt,
  collectChecks
}
