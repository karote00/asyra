/* eslint-disable @typescript-eslint/no-require-imports */
const { isDeepStrictEqual: same } = require('node:util')
const { createHash } = require('node:crypto')

const digestSelection = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')

function changedKeys(left, right) {
  return [...new Set([...Object.keys(left), ...Object.keys(right)])]
    .filter((key) => !same(left[key], right[key]))
    .sort()
}

// Include the actual selected files and commands, not just job names. Do not
// compare commit IDs or attempt numbers when comparing squash and merge trees.
function validationRecord(scope, result, env = process.env) {
  const { identity, source, relationshipMap } = scope
  const { executionPlan, fieldscopeProfileFiles, workspaceMatrix } =
    relationshipMap
  const { checks, cadence } = executionPlan
  const selection = {}

  const select = (key, data) => {
    selection[key] = digestSelection(data)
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

  return {
    pullRequest: Number(env.CI_PULL_REQUEST) || null,
    artifacts: checks.productionArtifacts,
    run: identity.run,
    base: source.base,
    tree: source.tree,
    cadence,
    selection,
    failures: result.blockers,
    outcome: result.status,
    environment: {
      os: process.platform,
      arch: process.arch,
      node: process.version,
      image: env.ImageVersion ?? 'unknown'
    }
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

function validationSummary(result) {
  if (!result.validation) {
    return []
  }

  const { tree, cadence } = result.validation

  return [
    '### Validation evidence',
    'Tree - ' + tree + ' - ' + cadence,
    'Full selection and evidence are in the workflow result artifact.',
    ''
  ]
}

module.exports = {
  compareValidation,
  validationRecord,
  digestSelection,
  validationSummary
}
