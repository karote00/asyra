/* eslint-disable @typescript-eslint/no-require-imports -- The scope producer runs before optional package installation. */
const {
  sameRevisionSeries,
  projection,
  projectedCheck,
  projectedGuard
} = require('./revision-groups.cjs')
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
function planRevision(scope, history, inspect = invalidatedOwners, delta) {
  if (
    !Array.isArray(history.changes) ||
    (history.changes.length && !validFiles(history.changes))
  ) {
    throw new Error('Invalid revision inputs')
  }

  const { relationshipMap: map, relationshipMapDigest, identity } = scope
  const changes = history.changes.filter(projectInput)
  let candidate = { ...scope, checkHistory: { ...history, changes } }
  const eligible =
    sameRevisionSeries(identity, history.identity) &&
    history.selection &&
    history.environment
  const projected = eligible && projection(candidate, delta)

  if (!eligible || (delta && !projected)) {
    candidate = { ...scope, checkHistory: undefined }
  }

  const { reused, bundle, unitOnly, groups } = planWorkspaceDispatch(
    candidate,
    inspect,
    projected
  )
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
  let dependencyWork

  for (const { name } of sourceChecks(map.executionPlan)) {
    const action = projected
      ? projectedCheck(candidate, name, projected)
      : planCheck(candidate, name, history.environment)

    if (action) {
      checks[name] = action
    }
  }

  for (const name of Object.values(dependencyChecks)) {
    const decision = projected && projectedGuard(candidate, name, projected)

    if (decision?.work) {
      dependencyWork = decision.work
    }

    if (
      projected
        ? decision?.reuse
        : planGuard(candidate, name, history.environment)
    ) {
      guards.push(name)
    }
  }

  return {
    ...history,
    impact: {
      identity,
      relationshipMapDigest,
      ...(scope.testReview ? { testReview: scope.testReview } : {}),
      reused,
      unitOnly,
      groups,
      ...(dependencyWork ? { dependencyWork } : {}),
      schedule,
      ...(bundle ? { bundle } : {}),
      checks,
      guards
    }
  }
}

module.exports = { planRevision }
