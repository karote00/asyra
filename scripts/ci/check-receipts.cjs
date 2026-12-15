/* eslint-disable @typescript-eslint/no-require-imports -- Shared by the workflow and local runner. */
const { isDeepStrictEqual: same } = require('node:util')
const {
  checkOwners,
  sourceChecks,
  matchesFileResults
} = require('./ci-script-selection.cjs')
const { validOutcome, reuseProof } = require('./check-reuse.cjs')
const { isSameRunEvidence } = require('./browser-results.cjs')
const { validRoutingReceipt } = require('./routing-contract.cjs')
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

  if (!same(proof, result.reuse)) {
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
        same(
          result.routingCases,
          scope.checkHistory.checks[name].routingCases
        ) &&
        validRoutingReceipt(proof.files, result.delta.routingCases)
      )
    }

    return validFileDelta(scope, proof, result.delta)
  }

  if (result.delta !== undefined) {
    return false
  }

  if (proof) {
    const coverage = (r) => {
      const {
        status,
        mode,
        inputs,
        executedFiles,
        excludedFiles,
        executedTests,
        routingCases
      } = r

      return {
        status,
        mode,
        inputs,
        executedFiles,
        excludedFiles,
        executedTests,
        routingCases
      }
    }

    return same(coverage(result), coverage(scope.checkHistory.checks[name]))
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
  validFileDelta,
  admittedIdentity,
  validCheckResults,
  validReceipt,
  collectChecks
}
