// The planner, producer and worker derive the same set from the admitted
// workspace graph. Only verified prerequisite owners can supply saved outputs.
/* eslint-disable-next-line @typescript-eslint/no-require-imports -- Shared with the dependency-free collector. */
const testCadence = require('./test-cadence.json')
const { workspaces } = testCadence

function prerequisiteBuilds({
  executionPlan,
  workspaceMatrix,
  workspaceGraph,
  availableBuilds
}) {
  if (
    executionPlan.cadence !== 'change' ||
    executionPlan.localOnly ||
    (!availableBuilds && workspaceMatrix.length < 2)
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
    if (availableBuilds?.includes(name)) {
      parents.add(name)
    }
  }

  if (
    !availableBuilds?.some((n) => parents.has(n)) &&
    ![...owners.values()].some((users) => users.size > 1)
  ) {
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

  if (
    !map.availableBuilds?.some((n) => parents.includes(n)) &&
    leaves.length === 1 &&
    tests.length <= 1
  ) {
    return { combined: leaves[0].name, builds: [...parents, leaves[0].name] }
  }

  return { builds: parents }
}

// Relative costs affect placement only. A build without tests has unit cost.
// Never share a test envelope with a scheduled or local browser selection.
function workerGroups(map, combined) {
  const { workspaceMatrix: matrix, executionPlan } = map
  const { workers, testWeights } = workspaces.pullRequest

  if (
    !Number.isSafeInteger(workers) ||
    workers < 1 ||
    Object.values(testWeights).some((n) => !Number.isSafeInteger(n) || n < 1)
  ) {
    throw new Error('Invalid workspace scheduling weights')
  }

  if (combined) {
    return [
      [
        matrix.find((w) => w.name === combined),
        ...matrix.filter((w) => w.name !== combined)
      ]
    ]
  }

  if (executionPlan.cadence !== 'change' || executionPlan.localOnly) {
    return matrix.map((entry) => [entry])
  }

  const weight = (entry) =>
    entry.testSelection.mode === 'not-selected'
      ? 1
      : (testWeights[entry.directory] ?? 1)

  const groups = Array.from(
    { length: Math.min(workers, matrix.length) },
    () => ({ cost: 0, entries: [] })
  )

  for (const entry of [...matrix].sort((a, b) => weight(b) - weight(a))) {
    const group = groups.reduce((a, b) => (a.cost <= b.cost ? a : b))

    group.entries.push(entry)
    group.cost += weight(entry)
  }

  return groups.map((group) => group.entries)
}

function installMode(map) {
  const { executionPlan: plan } = map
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

  return install
}

function workspaceResources(map) {
  const { executionPlan: plan, workspaceGraph } = map
  const change = plan.cadence === 'change'
  const groups = buildGroups(map)
  const { builds, combined } = groups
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
    install: map.schedule?.install ?? installMode(map),
    groups,

    jobs() {
      return workerGroups(map, combined).map((entries) => {
        const [first] = entries
        const modes = new Set(entries.map((w) => checkout(w.name)))

        return {
          combined: Boolean(combined),
          multiple: entries.length > 1,
          members: entries.map((w) => w.name),
          label: entries.map((w) => w.directory).join(' - '),
          name: first.name,
          directory: first.directory,
          checkout: ['complete', 'source', 'lean'].find((mode) =>
            modes.has(mode)
          ),
          artifactId: first.artifactId,
          e2eSelection: { mode: first.e2eSelection.mode }
        }
      })
    },

    builds: combined ? [] : builds,
    checkout,
    buildCheckout,
    combined
  }
}

// Persist plain data only. Workers cannot derive a different schedule from paths.
function workspaceSchedule(map) {
  const resources = workspaceResources(map)
  const { install, buildCheckout, builds, groups } = resources

  return { install, buildCheckout, builds, groups, jobs: resources.jobs() }
}

module.exports = { workspaceSchedule, workspaceResources }
