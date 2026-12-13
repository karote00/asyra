/* eslint-disable @typescript-eslint/no-require-imports */
const path = require('node:path')
const { isDeepStrictEqual: same } = require('node:util')
const { admitProject, evaluateProject } = require('../flow-files/api.cjs')
const { checkoutInputs } = require('../flow-files/source-inputs.cjs')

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

  const assignments = new Map()
  const text = git('cat-file', 'blob', 'HEAD:' + plan)

  for (const section of text.split(/^## /m)) {
    const task = section.match(/^Task \d+ - .+/)?.[0]

    if (task) {
      for (const [, id, link] of section.matchAll(
        /\[([\w-]+)\]\(([^)]+\.flow\.json)\)/g
      )) {
        assignments.set(path.posix.join(path.posix.dirname(plan), link), {
          id,
          task
        })
      }
    }
  }

  const comparison = {
    base,
    changed: new Set(paths),

    read: (file) => git('cat-file', 'blob', base + ':' + file)
  }
  const inventory = checkoutInputs(root, { cache, onWork, comparison })

  return { assignments, inventory }
}

// Compare the same criterion and its exact observation on both revisions.
// A binding change is never an acceptance decision. Only gaps that were
// already present under the current evaluator can be assigned to an owner.
function inheritedGaps(flow, priorFlow, current, prior) {
  if (
    !priorFlow ||
    flow.status !== 'stale' ||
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

    if (!before || node.status === 'excluded' || before.status === 'excluded') {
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
          (original && !same(item.observation, original.observation))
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

module.exports = { handoffScope, initialHandoff, compareProject, inheritedGaps }
