/* eslint-disable @typescript-eslint/no-require-imports */
const { isDeepStrictEqual: same } = require('node:util')
const { digestReview } = require('./flow-review.cjs')

function changedKeys(left, right) {
  return [...new Set([...Object.keys(left), ...Object.keys(right)])]
    .filter((key) => !same(left[key], right[key]))
    .sort()
}

// Include the actual selected files and commands, not just job names. Do not
// compare commit IDs or attempt numbers when comparing squash and merge trees.
function validationRecord(scope, result, env = process.env) {
  const { identity, flowReview, relationshipMap } = scope
  const { executionPlan, fieldscopeProfileFiles, workspaceMatrix } =
    relationshipMap
  const { checks, cadence } = executionPlan
  const selection = {}

  const select = (key, data) => {
    selection[key] = digestReview(data)
  }

  for (const [name, value] of Object.entries(checks)) {
    if (name !== 'workspaces') {
      select(name, value)
    }
  }

  for (const workspace of workspaceMatrix) {
    select(workspace.directory, workspace)
  }

  select('paths', executionPlan.changedPaths)
  select('profiles', fieldscopeProfileFiles ?? [])
  for (const item of flowReview.result.checked) {
    select(item.file, item.id)
  }

  for (const file of flowReview.result.planned) {
    select(file, 'planned')
  }

  return {
    run: identity.run,
    base: flowReview.base,
    tree: flowReview.tree,
    cadence,
    selection,
    failures: result.blockers,
    outcome: result.status,
    environment: {
      os: process.platform,
      arch: process.arch,
      node: process.version,
      image: env.ImageVersion ?? 'unknown'
    },
    owners: flowReview.result.deferred,
    flowBlockers: flowReview.result.blockers
  }
}

function compareValidation(previous, current) {
  if (!previous) {
    return { reason: 'unavailable' }
  }

  const changes = changedKeys(previous.selection, current.selection)
  const environment = changedKeys(previous.environment, current.environment)
  const detail = { previous: previous.run, changes, environment }

  if (previous.tree !== current.tree) {
    return { ...detail, reason: 'changed-tree' }
  }

  if (previous.cadence !== current.cadence) {
    return { ...detail, reason: 'broader-coverage' }
  }

  if (previous.base !== current.base) {
    return { ...detail, reason: 'changed-base' }
  }

  if (changes.length) {
    return { ...detail, reason: 'selection-drift' }
  }

  if (
    !same(previous.failures, current.failures) ||
    previous.outcome !== current.outcome
  ) {
    return {
      ...detail,
      reason: environment.length
        ? 'environment-difference'
        : 'execution-difference'
    }
  }

  return { ...detail, reason: 'equivalent' }
}

function addComparison(result, scope, prior, env = process.env) {
  if (!scope?.flowReview || !scope.relationshipMap?.executionPlan) {
    return
  }

  const record = validationRecord(scope, result, env)

  result.validation = record
  if (env.GITHUB_EVENT_NAME === 'pull_request') {
    return
  }

  const comparison = compareValidation(prior, record)

  result.comparison = comparison
  if (comparison.reason === 'selection-drift') {
    result.blockers.push(
      'Different checks selected for the same integrated change'
    )
    if (result.status === 'passed') {
      result.status = 'unverified'
    }
  }
}

function comparisonSummary(result) {
  if (!result.validation) {
    return []
  }

  const { owners, flowBlockers, tree, cadence } = result.validation
  const comparison = result.comparison

  const safe = (value) =>
    String(value)
      .replace(/[^a-zA-Z0-9_./ -]/g, ' ')
      .slice(0, 190)

  return [
    '### Validation comparison',
    'Tree - ' + tree + ' - ' + cadence,
    comparison
      ? 'Comparison - ' + comparison.reason
      : 'PR selection retained for the main comparison',
    ...(comparison?.previous ? ['Earlier run - ' + comparison.previous] : []),
    ...(comparison?.changes ?? [])
      .slice(0, 25)
      .map((k) => '- Changed selection - ' + safe(k)),
    ...(comparison?.environment ?? []).map(
      (k) => '- Changed environment - ' + safe(k)
    ),
    ...owners.map(
      (item) => '- Deferred - ' + safe(item.task) + ' - ' + safe(item.id)
    ),
    ...flowBlockers.slice(0, 15).map((item) => '- ' + safe(item)),
    'Full selection and evidence are in the workflow result artifact.',
    ''
  ]
}

module.exports = {
  compareValidation,
  validationRecord,
  addComparison,
  comparisonSummary
}
