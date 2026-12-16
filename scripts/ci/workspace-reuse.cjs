/* eslint-disable @typescript-eslint/no-require-imports -- Used by both the planner and dependency-free final collector. */
const {
  projectGroup,
  supervisorOwner,
  projectable
} = require('./revision-groups.cjs')
const { digestSelection } = require('./validation-parity.cjs')
const { validFiles, fixtureGroup } = require('./ci-script-selection.cjs')
const { runtime } = require('./check-reuse.cjs')
const { workspaces } = require('./test-cadence.json')
const { registeredScriptTests } = require('../ci-relationships.json')

// The complete map remains the admission contract. Only the physical work list
// is reduced. Unknown files, configuration, tools and resolution changes are cold.
function invalidatedOwners(map, changes) {
  const invalid = new Set()
  const local = new Set()
  const graph = map.workspaceGraph

  const all = () => new Set(graph.map((w) => w.name))

  if (!Array.isArray(changes) || (changes.length && !validFiles(changes))) {
    return all()
  }

  const sources = new Set(map.publicSources)
  const routed = new Map()

  for (const row of map.workspaceMatrix) {
    for (const file of row.inputPaths ?? []) {
      if (!routed.has(file)) {
        routed.set(file, [])
      }

      routed.get(file).push(row.name)
    }
  }

  for (const file of changes) {
    // The site verifies each canonical source when it loads the public pages.
    const publicPage =
      /^docs\/public\/(?:[\w./-]+\.md|generated\/[\w-]+\.json|content-manifest\.json)$/.test(
        file
      )

    if (publicPage || sources.has(file)) {
      const site = graph.find(
        (w) => w.directory === 'apps/asyra-framework-site'
      )

      if (site) {
        local.add(site.name)
      }

      if (publicPage) {
        continue
      }
    }

    if (registeredScriptTests.includes(file) || fixtureGroup(file)) {
      continue
    }

    if (/^docs\/ai\/[\w./-]+\.md$/.test(file)) {
      const consumer = graph.find((w) =>
        file.startsWith('docs/ai/' + w.directory + '/')
      )

      if (consumer) {
        local.add(consumer.name)
      }

      continue
    }

    // Use the same edges that selected the commands. A manifest can change
    // the dependency graph itself, invalidating even absent build owners.
    if (
      /(^|\/)(?:package\.json|yarn\.lock|\.yarnrc\.yml)$/.test(file) ||
      file.startsWith('.yarn/') ||
      file === 'turbo.json' ||
      file === 'turbo.base.json'
    ) {
      return all()
    }

    if (routed.has(file)) {
      for (const name of routed.get(file)) {
        local.add(name)
      }

      continue
    }

    // Reverted paths can be absent from the cumulative PR selection.
    if (/^create-app\/[^/]+\//.test(file) || file === 'README.md') {
      continue
    }

    const owner = graph.find((w) => file.startsWith(w.directory + '/'))

    if (
      owner &&
      file === owner.directory + '/README.md' &&
      !sources.has(file)
    ) {
      continue
    }

    if (!owner || owner.contentOnly) {
      return all()
    }

    if (supervisorOwner(file) === owner.directory) {
      local.add(owner.name)
      continue
    }

    const relative = file.slice(owner.directory.length + 1)

    if (relative.startsWith('scripts/') && projectable([file])) {
      invalid.add(owner.name)
      continue
    }

    if (
      !/^(?:src|lib|app|__tests__|components|server)\//.test(relative) ||
      /(?:^|\/)(?:package\.json|tsconfig[^/]*\.json|\.env.*|[^/]*\.config\.[^/]+)$/.test(
        relative
      )
    ) {
      return all()
    }

    // Test leaves belong to their own suite. Production changes propagate
    // through all workspace consumers, including embedded apps.
    if (
      /(?:^|\/)__tests__\/(?:[\w-]+\/)*[\w-]+\.test\.[cm]?[jt]sx?$/.test(
        relative
      )
    ) {
      local.add(owner.name)
      continue
    }

    invalid.add(owner.name)
  }

  for (const name of invalid) {
    for (const w of graph) {
      if (w.dependencies.includes(name)) {
        invalid.add(w.name)
      }
    }
  }

  return new Set([...invalid, ...local])
}

// A unit-only edit outside the registered type inputs cannot change the
// checked project. A compiler input, helper or configuration runs both leaves.
function separateTypes(row, changes) {
  const suite = workspaces.suites[row.directory]

  return (
    row.testSelection.mode === 'full' &&
    suite?.types &&
    suite.tasks.join(' ') === 'test:types test:unit' &&
    changes.length > 0 &&
    changes.every((file) => {
      const path = file.slice(row.directory.length + 1)

      return (
        file.startsWith(row.directory + '/') &&
        /^src\/(?:[\w-]+\/)*__tests__\/[\w-]+\.test\.ts$/.test(path) &&
        !suite.types.includes(path)
      )
    })
  )
}

function planWorkspaceDispatch(scope, inspect, delta) {
  const map = scope.relationshipMap
  const { identity, checkHistory: h } = scope
  const cold = { map, reused: [], unitOnly: [], groups: {} }
  const proof = h?.workspaces

  if (
    !proof ||
    !h.environment ||
    proof.environment !== h.environment ||
    map.executionPlan.cadence !== 'change' ||
    map.executionPlan.localOnly ||
    identity.repository === 'local' ||
    !h.identity ||
    h.identity.repository !== identity.repository ||
    h.identity.base !== identity.base ||
    h.identity.head === identity.head ||
    h.identity.run === identity.run ||
    proof.run !== h.identity.run ||
    proof.head !== h.identity.head ||
    !Array.isArray(proof.results) ||
    !h.selection
  ) {
    return cold
  }

  const invalid = inspect(map, h.changes)
  const changedRunners = new Set(h.changes.map(supervisorOwner).filter(Boolean))
  const changed = new Map(delta?.workspaceMatrix.map((row) => [row.name, row]))
  const groups = {}
  const reused = []
  const unitOnly = []

  for (const row of map.workspaceMatrix) {
    const matches = proof.results.filter((r) => r?.name === row.name)
    const selection = digestSelection(row)
    const prior = matches[0]
    const contract = prior?.selection === selection ? row : prior?.contract

    if (
      matches.length === 1 &&
      matches[0].directory === row.directory &&
      contract?.name === row.name &&
      contract.directory === row.directory &&
      matches[0].selection === digestSelection(contract) &&
      matches[0].status === 'success' &&
      matches[0].environment === h.environment &&
      h.selection[row.directory] === prior.selection &&
      row.e2eSelection.mode === 'not-selected'
    ) {
      // A runner edit also invalidates previously checked sibling groups.
      if (changedRunners.has(row.directory)) {
        continue
      }

      const group = projectGroup(
        scope,
        row,
        contract,
        changed.get(row.name),
        delta?.executionPlan
      )

      if (group?.reuse) {
        reused.push(row.name)
      } else if (group) {
        groups[row.name] = group
      } else if (
        !invalid.has(row.name) &&
        !changed.has(row.name) &&
        prior.selection === selection
      ) {
        reused.push(row.name)
      } else if (
        prior.selection === selection &&
        separateTypes(row, h.changes)
      ) {
        unitOnly.push(row.name)
      }
    }
  }

  // A top-level, direct Node test is outside the compiled source tree.
  // Do not extend this to TypeScript tests or source and configuration edits.
  const testOnly = new Set()

  for (const [name, group] of Object.entries(groups)) {
    const row = changed.get(name)

    if (
      group.selection.runner.command === 'direct' &&
      group.selection.inputs.every((file) =>
        /^__tests__\/[\w-]+\.test\.mjs$/.test(file)
      ) &&
      h.changes.every((file) =>
        group.selection.inputs.some(
          (input) => row.directory + '/' + input === file
        )
      )
    ) {
      testOnly.add(name)
    }
  }

  const prior = proof.bundle
  const available =
    prior?.environment === h.environment &&
    /^[a-f0-9]{64}$/.test(prior.digest) &&
    /^[1-9][0-9]*$/.test(prior.identity?.run) &&
    prior.identity.repository === identity.repository &&
    prior.identity.base === identity.base &&
    Array.isArray(prior.owners)
      ? prior.owners.filter(
          (n) => testOnly.has(n) || (!invalid.has(n) && !changed.has(n))
        )
      : []
  // Discard invalidated artifacts even on a push with no build consumers.
  const bundle = available.length ? { ...prior, owners: available } : undefined

  return { reused, bundle, unitOnly, groups }
}

function workspaceDispatch(scope) {
  const map = scope.relationshipMap
  const impact = scope.checkHistory?.impact

  if (!impact) {
    return { map, reused: [], unitOnly: [], groups: {} }
  }

  const { reused, unitOnly, bundle } = impact
  const workspaceMatrix = map.workspaceMatrix.filter(
    (w) => !reused.includes(w.name)
  )
  const pending = { ...map, workspaceMatrix, schedule: impact.schedule }

  if (bundle && workspaceMatrix.length) {
    pending.availableBuilds = bundle.owners
  }

  return { map: pending, reused, bundle, unitOnly, groups: impact.groups ?? {} }
}

// Only called for an admitted, successful aggregate. Prior receipts are never
// relabelled as current executions. Keep one bounded attestation per owner.
function workspaceProof(
  scope,
  records,
  buildDigest,
  environment = runtime(),
  buildEnvironment = environment
) {
  const { map, reused, bundle } = workspaceDispatch(scope)
  const { identity, relationshipMap, relationshipMapDigest } = scope
  const results = relationshipMap.workspaceMatrix.map((w) => {
    const inherited = reused.includes(w.name)
    const record = inherited
      ? scope.checkHistory.workspaces.results.find((r) => r.name === w.name)
      : records.find((r) => r.workspace === w.name)

    return {
      name: w.name,
      directory: w.directory,
      selection: digestSelection(w),
      contract: w,
      status: record?.status,
      environment: record?.environment,
      directCounts: record?.directCounts,
      origin: inherited ? record.origin : identity.run
    }
  })
  const groups = map.schedule.groups

  return {
    run: identity.run,
    head: identity.head,
    environment,
    results,
    ...(scope.checkHistory?.installations && {
      installations: scope.checkHistory.installations
    }),
    reused,
    bundle:
      buildDigest && groups.builds.length && !groups.combined
        ? {
            identity,
            relationshipMapDigest,
            environment: buildEnvironment,
            digest: buildDigest,
            owners: groups.builds
          }
        : bundle
  }
}

// Validate the entire predecessor matrix against the independent selection
// digests. A skipped producer is legitimate only if every row was inherited.
function admittedWorkspaces(previous) {
  const proof = previous.jobs?.workspaces
  const selection = previous.validation.selection
  const directories = Object.keys(selection).filter((key) => key.includes('/'))

  if (
    !proof ||
    proof.run !== previous.identity.run ||
    proof.head !== previous.identity.head ||
    !Array.isArray(proof.results) ||
    !Array.isArray(proof.reused) ||
    new Set(proof.reused).size !== proof.reused.length ||
    proof.results.length !== directories.length ||
    new Set(proof.results.map((r) => r?.directory)).size !==
      directories.length ||
    new Set(proof.results.map((r) => r?.name)).size !== directories.length ||
    !proof.reused.every((name) =>
      proof.results.some((r) => r?.name === name)
    ) ||
    previous.producerResults.workspaceValidation !==
      (proof.reused.length === directories.length ? 'skipped' : 'success')
  ) {
    return
  }

  if (
    proof.results.every(
      (row) =>
        row?.name &&
        directories.includes(row.directory) &&
        row.selection === selection[row.directory] &&
        row.status === 'success' &&
        /^[1-9][0-9]*$/.test(row.origin) &&
        proof.reused.includes(row.name) === (row.origin !== proof.run)
    )
  ) {
    return proof
  }
}

module.exports = {
  planWorkspaceDispatch,
  admittedWorkspaces,
  workspaceDispatch,
  workspaceProof,
  invalidatedOwners,
  separateTypes
}
