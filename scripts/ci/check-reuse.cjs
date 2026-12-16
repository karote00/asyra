/* eslint-disable @typescript-eslint/no-require-imports -- Shared with the workflow collector. */
const { isDeepStrictEqual: same } = require('node:util')
const { matchesFileResults, validFiles } = require('./ci-script-selection.cjs')
const { validRoutingReceipt } = require('./routing-contract.cjs')
const { isSameRunEvidence } = require('./browser-results.cjs')
const { digestSelection } = require('./validation-parity.cjs')

function validDelta(name, proof, delta) {
  if (!delta || !validFiles(proof.files)) {
    return false
  }

  if (name === 'repositoryScripts') {
    return (
      delta.status === 'passed' &&
      same(delta.executedTests, proof.files) &&
      validRoutingReceipt(proof.files, delta.routingCases)
    )
  }

  return matchesFileResults({ mode: 'files', inputs: proof.files }, delta)
}

// Recheck physical execution before trusting cumulative coverage, including
// when a previous incremental result becomes the next revision's baseline.
function validExecution(name, selection, { reuse, delta }) {
  if (reuse === undefined) {
    return delta === undefined
  }

  if (!reuse?.from || selection.mode === 'not-selected') {
    return false
  }

  if (reuse.kind === 'reuse') {
    return delta === undefined && reuse.files === undefined
  }

  if (reuse.kind !== 'incremental' || !validDelta(name, reuse, delta)) {
    return false
  }

  const selected =
    name === 'repositoryScripts' ? selection.tests : selection.inputs

  return (
    selection.mode === 'full' ||
    reuse.files.every((file) => selected?.includes(file))
  )
}

function validOutcome(name, selection, result) {
  if (
    !result ||
    !validExecution(name, selection, result) ||
    result.mode !== selection.mode ||
    !same(result.inputs, selection.inputs)
  ) {
    return false
  }

  if (selection.mode === 'not-selected') {
    return (
      result.status === 'not-selected' &&
      ['routingCases', 'executedTests', 'executedFiles', 'reuse'].every(
        (k) => result[k] === undefined
      )
    )
  }

  if (name === 'repositoryScripts' && selection.mode === 'files') {
    return (
      result.status === 'passed' &&
      validRoutingReceipt(selection.tests, result.routingCases) &&
      same(result.executedTests, selection.tests)
    )
  }

  if (name === 'lint' || (name === 'naming' && selection.mode === 'files')) {
    return matchesFileResults(selection, result)
  }

  return result.status === 'passed'
}

function runtime(env = process.env) {
  if (!env.ImageVersion || !env.ImageOS) {
    return null
  }

  return digestSelection([
    process.platform,
    process.arch,
    process.version,
    env.ImageOS,
    env.ImageVersion,
    process.cwd(),
    env.CI,
    env.LANG,
    env.TZ,
    env.APP_URL,
    env.COLLABORATION_WS_HOST,
    env.COLLABORATION_WS_PORT,
    env.VITE_COLLABORATION_WS_URL
  ])
}

// Only literal, independent source files may use the content delta. Anything
// else (including a new config, plugin, runner, manifest or lock) goes cold.
function independentFile(file) {
  return /^(?:(?:apps|packages|sdk)\/[\w-]+\/src\/(?:[\w-]+\/)*|scripts\/__tests__\/)[\w-]+(?:\.test)?\.[cm]?[jt]sx?$/.test(
    file
  )
}

function decideReuse(name, selection, prior, environment) {
  const fresh = { kind: 'fresh' }

  if (
    !prior ||
    !environment ||
    prior.environment !== environment ||
    !['lint', 'naming', 'repositoryScripts'].includes(name) ||
    !same(prior.selection, selection) ||
    selection.mode === 'not-selected' ||
    !validOutcome(name, selection, prior.result) ||
    prior.result.status !== 'passed' ||
    !Array.isArray(prior.changes) ||
    (prior.changes.length && !validFiles(prior.changes))
  ) {
    return fresh
  }

  const reuse = { kind: 'reuse' }

  if (!prior.changes.length) {
    return reuse
  }

  // Only the scope producer can project a nonempty repository delta.
  // A path alone cannot prove that the test graph and policy still hold.
  if (name === 'repositoryScripts') {
    return fresh
  }

  if (name === 'naming') {
    if (selection.mode === 'full' && prior.changes.every(independentFile)) {
      return { kind: 'incremental', files: prior.changes }
    }

    // File mode also reads fixed root
    // branding inputs and workspace manifests, never ignore edits to these.
    return selection.mode === 'files' &&
      prior.changes.every(
        (file) => independentFile(file) && !selection.inputs.includes(file)
      )
      ? reuse
      : fresh
  }

  const files = prior.changes.filter(
    (file) => !/^docs\/[\w./-]+\.md$/.test(file)
  )

  if (!files.length) {
    return reuse
  }

  if (!files.every(independentFile)) {
    return fresh
  }

  if (selection.mode === 'files') {
    return files.some((file) => selection.inputs.includes(file)) ? fresh : reuse
  }

  return { kind: 'incremental', files }
}

// Dependency scans read workspace sources and the manifest index. Turbo
// generation consumes workspace metadata only. Keep the external audit live.
const dependencyChecks = {
  dependencies: 'dependencyValidation',
  'build-graph': 'turboValidation'
}

function planGuard(scope, name, environment) {
  const history = scope.checkHistory
  const plan = scope.relationshipMap.executionPlan
  const selection = plan.checks[name]
  const receipt = history?.guards?.[name]

  if (
    !Object.values(dependencyChecks).includes(name) ||
    !environment ||
    receipt?.status !== 'success' ||
    receipt.environment !== environment ||
    !selection ||
    selection.mode === 'not-selected' ||
    plan.localOnly ||
    plan.cadence !== 'change' ||
    scope.identity.repository === 'local' ||
    history.selection[name] !== digestSelection(selection) ||
    !Array.isArray(history.changes) ||
    (history.changes.length && !validFiles(history.changes))
  ) {
    return
  }

  if (
    history.changes.every(
      (file) =>
        /^docs\/[\w./-]+\.md$/.test(file) ||
        (independentFile(file) &&
          (name === 'turboValidation' || file.startsWith('scripts/__tests__/')))
    )
  ) {
    return history.identity
  }
}

function dependencyWork(scope, name, environment) {
  const history = scope.checkHistory

  if (
    name === 'dependencyValidation' &&
    environment &&
    environment === history?.environment
  ) {
    return history.impact?.dependencyWork
  }
}

function readGuardReceipts(scope, env, identity) {
  const guards = {}

  for (const name of Object.values(dependencyChecks)) {
    const mode = scope.relationshipMap.executionPlan.checks[name].mode
    const data = env['CI_GUARD_' + name.toUpperCase()]

    if (mode === 'not-selected') {
      if (data) {
        throw new Error('Unexpected dependency receipt')
      }

      continue
    }

    const receipt = JSON.parse(data)

    if (
      !isSameRunEvidence(scope.identity, receipt.identity) ||
      !isSameRunEvidence(receipt.identity, identity) ||
      receipt.name !== name ||
      receipt.status !== 'success' ||
      receipt.digest !== scope.relationshipMapDigest ||
      !same(receipt.work, dependencyWork(scope, name, receipt.environment)) ||
      !same(receipt.from, guardProof(scope, name, receipt.environment))
    ) {
      throw new Error('Unverified dependency receipt - ' + name)
    }

    guards[name] = receipt
  }

  return guards
}

function historyFor(scope, name) {
  const history = scope.checkHistory
  const plan = scope.relationshipMap.executionPlan

  if (
    !history ||
    plan.localOnly ||
    plan.cadence !== 'change' ||
    scope.identity.repository === 'local'
  ) {
    return
  }

  const selection = plan.checks[name]
  const result = history.checks?.[name]

  if (history.selection[name] !== digestSelection(selection)) {
    return
  }

  return {
    result,
    selection,
    environment: result?.environment,
    changes: history.changes
  }
}

function planCheck(scope, name, environment) {
  const prior = historyFor(scope, name)
  const action = decideReuse(
    name,
    scope.relationshipMap.executionPlan.checks[name],
    prior,
    environment
  )

  if (action.kind === 'fresh') {
    return
  }

  return { ...action, from: scope.checkHistory.identity }
}

function guardProof(scope, name, environment) {
  const h = scope.checkHistory

  if (
    environment &&
    h?.environment === environment &&
    h.impact?.guards.includes(name)
  ) {
    return h.identity
  }
}

function reuseProof(scope, name, environment) {
  const h = scope.checkHistory

  if (environment && h?.environment === environment) {
    return h.impact?.checks[name]
  }
}

function checkHistoryDigest(scope, expected) {
  const history = scope?.checkHistory

  if (
    history &&
    (!history.impact ||
      !same(history.impact.identity, scope.identity) ||
      !same(history.impact.testReview, scope.testReview) ||
      history.impact.relationshipMapDigest !== scope.relationshipMapDigest)
  ) {
    throw new Error('Unbound revision impact')
  }

  if (
    (scope?.checkHistory ? digestSelection(scope.checkHistory) : '') !==
    (expected ?? '')
  ) {
    throw new Error('Unverified check history')
  }
}

module.exports = {
  dependencyWork,
  planGuard,
  planCheck,
  guardProof,
  dependencyChecks,
  readGuardReceipts,
  validDelta,
  validOutcome,
  decideReuse,
  runtime,
  reuseProof,
  checkHistoryDigest
}
