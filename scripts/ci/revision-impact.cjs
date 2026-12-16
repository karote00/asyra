/* eslint-disable @typescript-eslint/no-require-imports -- The scope producer runs before optional package installation. */
const { workspaceSchedule } = require('./workspace-resources.cjs')
const { projectInput } = require('./project-inputs.cjs')
const { validFiles, sourceChecks } = require('./ci-script-selection.cjs')
const {
  planWorkspaceDispatch,
  invalidatedOwners
} = require('./workspace-reuse.cjs')
const { planGuard, planCheck, dependencyChecks } = require('./check-reuse.cjs')

// Run once in scope. The authenticated history includes this decision and the
// original delta. Workers verify the binding and read only their own result.
function planRevision(scope, history, inspect = invalidatedOwners) {
  if (
    !Array.isArray(history.changes) ||
    (history.changes.length && !validFiles(history.changes))
  ) {
    throw new Error('Invalid revision inputs')
  }

  const { relationshipMap: map, relationshipMapDigest, identity } = scope
  const changes = history.changes.filter(projectInput)
  const candidate = { ...scope, checkHistory: { ...history, changes } }
  const { reused, bundle, unitOnly } = planWorkspaceDispatch(candidate, inspect)
  const schedule =
    reused.length || bundle
      ? workspaceSchedule({
          ...map,
          workspaceMatrix: map.workspaceMatrix.filter(
            (w) => !reused.includes(w.name)
          ),
          ...(bundle ? { availableBuilds: bundle.owners } : {})
        })
      : map.schedule
  const checks = {}
  const guards = []

  for (const { name } of sourceChecks(map.executionPlan)) {
    const action = planCheck(candidate, name, history.environment)

    if (action) {
      checks[name] = action
    }
  }

  for (const name of Object.values(dependencyChecks)) {
    if (planGuard(candidate, name, history.environment)) {
      guards.push(name)
    }
  }

  return {
    ...history,
    impact: {
      identity,
      relationshipMapDigest,
      reused,
      unitOnly,
      schedule,
      ...(bundle ? { bundle } : {}),
      checks,
      guards
    }
  }
}

module.exports = { planRevision }
