/* eslint-disable @typescript-eslint/no-require-imports */
const path = require('node:path')
const { isDeepStrictEqual: same } = require('node:util')
const { admitProject, evaluateProject } = require('../flow-files/api.cjs')
const { timingOnly, additionalChecks } = require('./timing-impact.cjs')
const { reusedEvidence } = require('../flow-files/policy.cjs')
const { checkoutInputs, matches } = require('../flow-files/source-inputs.cjs')

const plan =
  'docs/ai/tools/flow-inspector/plans/flow-inspector-owner-repair-plan.md'
const collector = 'tools/flow-inspector/control-plane/current-flows.cjs'
const maintenanceFiles = new Set([
  '.github/workflows/main.yml',
  'apps/asyra-design/playwright-functional-flow-contracts.json',
  'scripts/ci-relationships.json',
  'scripts/ci-scope.mjs',
  'package.json',
  'docs/public/generated/package-reference.json',
  'docs/public/generated/source-map.json'
])

// The first input-bound assessment and the assignment of outstanding work
// ship together. Subsequent changes to either file are ordinary strict checks.
function handoffScope(scope) {
  const paths = scope?.changedPaths

  return (
    scope?.mode === 'incremental' &&
    scope.cadence === 'change' &&
    Array.isArray(paths) &&
    paths.includes(plan) &&
    paths.includes(collector) &&
    paths.every(
      (file) =>
        !file.split('/').includes('..') &&
        (maintenanceFiles.has(file) ||
          file.startsWith('tools/flow-inspector/') ||
          /^docs\/ai\/.+\.md$/.test(file) ||
          /^(?:apps|docs\/ai)\/.+\.flow\.json$/.test(file) ||
          /^(?:scripts|apps|docs\/ai)\/(?:.*\/)?__tests__\/[^/]+\.test\.[cm]js$/.test(
            file
          ))
    )
  )
}

function initialHandoff(root, scope, git, base, cache, onWork) {
  if (
    !handoffScope(scope) ||
    git('ls-tree', '--name-only', base, '--', plan, collector)
  ) {
    return null
  }

  const paths = git('diff', '--no-renames', '--name-only', '-z', base, 'HEAD')
    .split('\0')
    .filter(Boolean)

  if (
    !same(paths.sort(), [...scope.changedPaths].sort()) ||
    git(
      'diff',
      '--no-renames',
      '--diff-filter=D',
      '--name-only',
      base,
      'HEAD',
      '--',
      '*.flow.json'
    )
  ) {
    return null
  }

  if (paths.includes('package.json')) {
    if (!git('ls-tree', '--name-only', base, '--', 'package.json')) {
      return null
    }

    const manifest = (revision) => {
      const value = JSON.parse(
        git('cat-file', 'blob', revision + ':package.json')
      )

      delete value.scripts?.['test:scripts']

      return value
    }

    if (!same(manifest(base), manifest('HEAD'))) {
      return null
    }
  }

  return comparisonFor(root, git, base, cache, onWork, paths, 'HEAD')
}

// Use only ownership that was already present on the target branch. A PR
// cannot assign its own gaps or turn a scheduled review into a deferral.
function assignedHandoff(root, scope, git, base, cache, onWork) {
  if (
    scope.mode !== 'incremental' ||
    scope.cadence !== 'change' ||
    !scope.changedPaths.length ||
    scope.changedPaths.includes(plan) ||
    scope.unknownRelations?.length ||
    !git('ls-tree', '--name-only', base, '--', plan)
  ) {
    return null
  }

  const paths = git('diff', '--no-renames', '--name-only', '-z', base, 'HEAD')
    .split('\0')
    .filter(Boolean)

  if (!same(paths.sort(), [...scope.changedPaths].sort())) {
    return null
  }

  return comparisonFor(root, git, base, cache, onWork, paths, base)
}

function comparisonFor(root, git, base, cache, onWork, paths, revision) {
  const assignments = new Map()
  const text = git('cat-file', 'blob', revision + ':' + plan)

  for (const section of text.split(/^## /m)) {
    const task = section.match(/^Task \d+ - .+/)?.[0]

    if (task) {
      for (const [, id, link] of section.matchAll(
        /\[([\w-]+)\]\(([^)]+\.flow\.json)\)/g
      )) {
        const file = path.posix.join(path.posix.dirname(plan), link)

        assignments.set(file, assignments.has(file) ? null : { id, task })
      }
    }
  }

  const blobs = new Map()

  function read(file) {
    if (!blobs.has(file)) {
      blobs.set(file, git('cat-file', 'blob', base + ':' + file))
    }

    return blobs.get(file)
  }

  const comparison = {
    base,
    changed: new Set(paths),

    read
  }
  const inventory = checkoutInputs(root, { cache, onWork, comparison })

  const neutral = new Map()

  function runnerInput(file) {
    if (!neutral.has(file)) {
      let timing = false

      if (
        (/\.(?:config|test|spec|browser-test)\.[cm]?[jt]sx?$/.test(file) ||
          file === 'package.json' ||
          file === 'docs/public/generated/source-map.json' ||
          file === 'scripts/ci-relationships.json') &&
        git('ls-tree', '--name-only', base, '--', file) &&
        git('ls-tree', '--name-only', 'HEAD', '--', file)
      ) {
        const source = read(file)
        const candidate = git('cat-file', 'blob', 'HEAD:' + file)

        if (file === 'docs/public/generated/source-map.json') {
          timing =
            comparison.changed.has('package.json') &&
            runnerInput('package.json') &&
            additionalChecks(
              file,
              source,
              candidate,
              read('package.json'),
              git('cat-file', 'blob', 'HEAD:package.json')
            )
        } else {
          timing = file.endsWith('.json')
            ? additionalChecks(file, source, candidate)
            : timingOnly(file, source, candidate)
        }
      }

      neutral.set(file, timing)
    }

    return neutral.get(file)
  }

  return { assignments, inventory, initial: revision === 'HEAD', runnerInput }
}

// Compare the same criterion and its exact observation on both revisions.
// A binding change is never an acceptance decision. Only gaps that were
// already present under the current evaluator can be assigned to an owner.
function inheritedGaps(flow, priorFlow, current, prior, allowRefresh = false) {
  if (
    !priorFlow ||
    flow.status !== priorFlow.status ||
    !['stale', 'blocked'].includes(flow.status) ||
    !same(current.warnings, prior.warnings) ||
    !same(current.progress, prior.progress) ||
    !same(current.sources, prior.sources)
  ) {
    return false
  }

  const nodes = (value) => [...value.nodes, value.integration]

  const previous = new Map(nodes(priorFlow).map((node) => [node.id, node]))
  const executions = new Set(prior.observations.map((item) => item.executionId))

  for (const node of nodes(flow)) {
    const before = previous.get(node.id)

    if (
      !before ||
      (flow.status === 'blocked' && node.status !== before.status) ||
      node.status === 'excluded' ||
      before.status === 'excluded'
    ) {
      return false
    }

    const old = new Map(before.criteria.map((item) => [item.id, item]))

    for (const item of node.criteria) {
      const original = old.get(item.id)

      old.delete(item.id)
      if (item.satisfied) {
        if (
          (!original &&
            (item.kind !== 'automated' ||
              executions.has(item.observation.executionId))) ||
          (original &&
            !same(item.observation, original.observation) &&
            !(
              allowRefresh &&
              original.satisfied &&
              item.kind === 'automated' &&
              !reusedEvidence(
                original.observation,
                item.observation,
                item.binding
              )
            ))
        ) {
          return false
        }

        continue
      }

      if (
        !original ||
        !['missing', 'stale'].includes(item.status) ||
        original.status !== item.status ||
        original.kind !== item.kind ||
        !same(item.observation, original.observation)
      ) {
        return false
      }
    }

    // Superseded automated selectors can be retired with their obsolete
    // results. A current pass, manual decision or failure cannot disappear.
    for (const retired of old.values()) {
      if (
        retired.kind !== 'automated' ||
        retired.status !== 'stale' ||
        retired.observation?.status !== 'passed'
      ) {
        return false
      }
    }

    previous.delete(node.id)
  }

  return previous.size === 0
}

function compareProject(handoff, directory, documents) {
  if (!handoff || documents.some((doc) => !doc)) {
    return new Map()
  }

  const inputs = handoff.inventory.inputs(directory, documents)
  const evaluation = evaluateProject(admitProject(documents, inputs))

  return new Map(evaluation.flows.map((flow) => [flow.id, flow]))
}

// A directory shared with another project selects the Flow but does not
// confer ownership of that directory. A concrete change still needs proof.
function assignedDecision({
  snapshot,
  doc,
  project,
  file,
  changes,
  handoff,
  prior,
  flow,
  previous
}) {
  const assignment = handoff.assignments.get(file)

  if (flow.status !== 'stale') {
    return null
  }

  if (handoff.initial) {
    return assignment?.id === doc.flowId &&
      inheritedGaps(flow, previous, doc.current, prior.current)
      ? assignment
      : null
  }

  if (
    !same(doc.definition, prior.definition) ||
    !same(doc.current.notes, prior.current.notes) ||
    !inheritedGaps(flow, previous, doc.current, prior.current, true)
  ) {
    return null
  }

  const owner = project.prefix || path.posix.dirname(file)
  let clocksOnly = true
  const matched = new Set()

  for (const node of [...doc.definition.nodes, { id: 'integration' }]) {
    for (const ref of snapshot.inputs[doc.flowId + '/' + node.id].refs) {
      for (const name of changes) {
        if (!matches(name, ref)) {
          continue
        }

        matched.add(name)
        if (handoff.runnerInput(name)) {
          continue
        }

        clocksOnly = false
        if (matches(name, owner) || !name.startsWith(ref + '/')) {
          return null
        }
      }
    }
  }

  if (!matched.size) {
    return null
  }

  if (clocksOnly) {
    if (
      changes.some(
        (name) =>
          matches(name, owner) &&
          !matched.has(name) &&
          name !== file &&
          !handoff.runnerInput(name)
      )
    ) {
      return null
    }

    const owners = [
      ...new Set(prior.definition.nodes.map((n) => n.owner))
    ].sort()

    if (!owners.length || !owners.every(Boolean)) {
      return null
    }

    return {
      id: doc.flowId,
      task: assignment?.task ?? owners.join(', '),
      basis: 'runner-only',
      inputs: [...matched].sort()
    }
  }

  if (
    changes.some((name) => matches(name, owner)) ||
    !same(doc, prior) ||
    doc.current.observations.some(
      (o) => !['passed', 'accepted'].includes(o.status)
    )
  ) {
    return null
  }

  return assignment?.id === doc.flowId ? assignment : null
}

// Consumers selected only through a dependency retain their raw blocked state.
// Each link must be unchanged and lead to proven clock edits in this project.
function dependentDecision({
  doc,
  prior,
  previous,
  flow,
  selected,
  snapshot,
  directory
}) {
  if (
    !same(doc, prior) ||
    !inheritedGaps(flow, previous, doc.current, prior.current) ||
    doc.current.observations.some(
      (o) => !['passed', 'accepted'].includes(o.status)
    )
  ) {
    return null
  }

  const parents = new Set()

  for (const node of doc.definition.nodes) {
    for (const { flowId } of node.dependsOn) {
      if (flowId !== doc.flowId && selected.has(flowId)) {
        parents.add(path.join(directory, snapshot.files[flowId]))
      }
    }
  }

  if (!parents.size) {
    return null
  }

  return {
    id: doc.flowId,
    basis: 'dependent',
    task: [...new Set(doc.definition.nodes.map((n) => n.owner))]
      .sort()
      .join(', '),
    parents: [...parents].sort()
  }
}

module.exports = {
  dependentDecision,
  handoffScope,
  initialHandoff,
  assignedHandoff,
  assignedDecision,
  compareProject,
  inheritedGaps
}
