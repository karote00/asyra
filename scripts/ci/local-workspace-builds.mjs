import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { inventoryTree } from './execution/artifacts.mjs'

export function localBuildPlan(graph, names) {
  const byName = new Map(graph.map((w) => [w.name, w]))
  const visiting = new Set()
  const owners = new Map()

  if (
    !names.length ||
    new Set(names).size !== names.length ||
    byName.size !== graph.length
  ) {
    throw new Error('Invalid local build owners')
  }

  function visit(name) {
    const w = byName.get(name)

    if (!w || visiting.has(name)) {
      throw new Error('Missing or cyclic local build dependency - ' + name)
    }

    if (!w.buildTask || owners.has(name)) {
      return
    }

    visiting.add(name)
    for (const dep of w.dependencies) {
      visit(dep)
    }

    visiting.delete(name)
    owners.set(name, {
      name,
      directory: w.directory,
      task: name + '#' + w.buildTask,
      source: Boolean(w.sourceExports?.length)
    })
  }

  names.forEach(visit)
  if (names.some((name) => !owners.has(name))) {
    throw new Error('Missing local build task')
  }

  return {
    owners: [...owners.values()],
    tasks: [...owners.values()].map((w) => w.task).sort()
  }
}

export function validateLocalBuilds(plan, tasks) {
  if (
    !Array.isArray(tasks) ||
    tasks.some((task) => task?.execution?.exitCode !== 0) ||
    !isDeepStrictEqual(tasks.map((t) => t.taskId).sort(), plan.tasks)
  ) {
    throw new Error('Incomplete, expanded, duplicate or failed local build')
  }

  return plan.tasks
}

export function buildOnce(plan, root) {
  const runs = path.join(root, '.turbo/runs')

  const list = () =>
    fs.existsSync(runs)
      ? fs.readdirSync(runs).filter((f) => f.endsWith('.json'))
      : []

  const existing = new Set(list())

  execFileSync(
    'yarn',
    ['turbo', 'run', ...plan.tasks, '--concurrency=2', '--summarize'],
    {
      cwd: root,
      stdio: 'inherit'
    }
  )
  const added = list().filter((f) => !existing.has(f))

  if (added.length !== 1) {
    throw new Error('Missing or ambiguous local build summary')
  }

  const summary = JSON.parse(fs.readFileSync(path.join(runs, added[0]), 'utf8'))

  validateLocalBuilds(plan, summary.tasks)

  return summary.tasks.map(({ taskId, execution }) => ({
    taskId,
    execution: { exitCode: execution.exitCode }
  }))
}

// Each local browser worker runs in its own process. Only the first fresh
// worker builds. Siblings must verify its exact run and surviving outputs.
export function prepareLocalBuilds(
  evidence,
  workspace,
  names,
  root,
  directory
) {
  const { identity, relationshipMapDigest, relationshipMap: map } = evidence

  if (
    identity.repository !== 'local' ||
    !map.executionPlan.localOnly ||
    !Array.isArray(names) ||
    !names.includes(workspace.name) ||
    names.some(
      (name) => !map.workspaceMatrix.some((w) => w.name === name && w.buildTask)
    )
  ) {
    throw new Error('Invalid local build selection')
  }

  const plan = localBuildPlan(map.workspaceGraph, names)
  const file = path.join(directory, 'local-builds.json')
  const scope = { identity, relationshipMapDigest, names }
  const first = names[0] === workspace.name

  if (first) {
    const tasks = buildOnce(plan, root)

    fs.writeFileSync(file, JSON.stringify({ scope, tasks }), {
      flag: 'wx',
      mode: 0o600
    })
  }

  const record = JSON.parse(fs.readFileSync(file, 'utf8'))

  if (!isDeepStrictEqual(scope, record.scope)) {
    throw new Error('Stale local build evidence')
  }

  validateLocalBuilds(plan, record.tasks)
  for (const owner of plan.owners) {
    if (!owner.source) {
      inventoryTree(path.join(root, owner.directory, 'dist'))
    }
  }

  return { ...plan, combined: true }
}
