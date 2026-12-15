// The planner, producer and worker derive the same set from the admitted
// workspace graph. No build outputs survive a workflow run or rerun.
/* eslint-disable-next-line @typescript-eslint/no-require-imports -- Shared with the dependency-free collector. */
const testCadence = require('./test-cadence.json')
const { workspaces } = testCadence

function prerequisiteBuilds({
  executionPlan,
  workspaceMatrix,
  workspaceGraph
}) {
  if (
    executionPlan.cadence !== 'change' ||
    executionPlan.localOnly ||
    workspaceMatrix.length < 2
  ) {
    return []
  }

  const graph = new Map(workspaceGraph.map((w) => [w.name, w]))
  const owners = new Map()
  const parents = new Set()

  const visit = (name, owner, stack) => {
    const node = graph.get(name)

    if (!node?.buildTask) {
      return
    }

    if (stack.has(name)) {
      throw new Error('Cyclic workspace build: ' + name)
    }

    if (!owners.has(name)) {
      owners.set(name, new Set())
    }

    if (owners.get(name).has(owner)) {
      return
    }

    owners.get(name).add(owner)
    stack.add(name)
    for (const dependency of node.dependencies) {
      if (graph.get(dependency)?.buildTask) {
        parents.add(dependency)
        visit(dependency, owner, stack)
      }
    }

    stack.delete(name)
  }

  for (const { name } of workspaceMatrix) {
    visit(name, name, new Set())
  }

  if (![...owners.values()].some((users) => users.size > 1)) {
    return []
  }

  // A worker runs its own leaf with --only. Include its private dependencies
  // too so that the cut never drops one side of a diamond.
  return [...parents].sort()
}

// When one terminal task builds the entire selection, its focused install
// includes every owner. Keep independent test suites parallel.
function buildGroups(map) {
  const parents = prerequisiteBuilds(map)

  if (!parents.length) {
    return { builds: [] }
  }

  const leaves = map.workspaceMatrix.filter((w) => !parents.includes(w.name))
  const tests = map.workspaceMatrix.filter(
    (w) => w.testSelection.mode !== 'not-selected'
  )

  if (leaves.length === 1 && tests.length <= 1) {
    return { combined: leaves[0].name, builds: [...parents, leaves[0].name] }
  }

  return { builds: parents }
}

function workspaceResources(map) {
  const { executionPlan: plan, workspaceGraph } = map
  const change = plan.cadence === 'change'
  const audit = plan.checks.securityAudit
  const proven = new Set(map.focusedInstallInputs ?? [])
  const localLock =
    audit.mode === 'full' &&
    audit.inputs?.includes('yarn.lock') &&
    audit.inputs.length > 1 &&
    audit.inputs.every((file) => proven.has(file))
  const install =
    change &&
    (audit.mode === 'not-selected' || localLock) &&
    !plan.changedPaths.some(
      (file) =>
        (/(^|\/)(?:package\.json|yarn\.lock|\.yarnrc\.yml)$/.test(file) &&
          !map.commandOnlyManifests?.includes(file) &&
          !(localLock && proven.has(file))) ||
        file.startsWith('.yarn/')
    )
      ? 'focus'
      : 'project'
  const { builds, combined } = buildGroups(map)
  const byName = new Map(workspaceGraph.map((w) => [w.name, w]))

  const checkout = (name, visited = new Set()) => {
    const owner = byName.get(name)

    if (!change || !owner) {
      return 'complete'
    }

    if (visited.has(name)) {
      return 'lean'
    }

    visited.add(name)
    const modes = new Set(
      owner.dependencies.map((dep) => checkout(dep, visited))
    )
    const policy = workspaces.checkout

    if (policy.complete.includes(owner.directory) || modes.has('complete')) {
      return 'complete'
    }

    return policy.source.includes(owner.directory) || modes.has('source')
      ? 'source'
      : 'lean'
  }

  const modes = builds.map((name) => checkout(name))
  const buildCheckout =
    ['complete', 'source', 'lean'].find((mode) => modes.includes(mode)) ??
    'lean'

  return {
    install,

    priority(workspace) {
      if (!change || workspace.testSelection.mode === 'not-selected') {
        return 0
      }

      const order = workspaces.priority
      const index = order.indexOf(workspace.directory)

      return index < 0 ? 0 : order.length - index
    },

    builds: combined ? [] : builds,
    checkout,
    buildCheckout,
    combined
  }
}

module.exports = { buildGroups, workspaceResources }
