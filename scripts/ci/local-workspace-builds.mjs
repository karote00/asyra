import { artifactBuildEnvironment } from '../production-artifact-verification.mjs'
import { ARTIFACT_APPS } from '../production-artifact-targets.mjs'
import { DEPLOYMENT_APPS } from '../cloudflare-targets.mjs'
import assert from 'node:assert/strict'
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

export function buildOnce(plan, root, execute = execFileSync) {
  const runs = path.join(root, '.turbo/runs')

  const list = () =>
    fs.existsSync(runs)
      ? fs.readdirSync(runs).filter((f) => f.endsWith('.json'))
      : []

  const existing = new Set(list())

  execute(
    'yarn',
    ['turbo', 'run', ...plan.tasks, '--concurrency=2', '--summarize'],
    {
      cwd: root,
      env: artifactBuildEnvironment(plan.tasks),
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

export function localProduct(root, owner) {
  const workspace = path.join(root, owner.directory)
  const manifest = JSON.parse(
    fs.readFileSync(path.join(workspace, 'package.json'), 'utf8')
  )
  const script = owner.task.split('#')[1]
  const output = DEPLOYMENT_APPS.find(
    (app) => app.root === owner.directory
  )?.output
  const folder = output ? path.join(root, output) : path.join(workspace, 'dist')

  assert.equal(fs.realpathSync(folder), folder)
  if (manifest.scripts[script] === 'next build') {
    return inventoryTree(folder, {
      localNext: {
        modules: path.join(root, 'node_modules'),
        dependencies: Object.keys(manifest.dependencies)
      }
    })
  }

  return inventoryTree(folder)
}

export function verifyLocalProduct(root, owner, products) {
  if (!owner.source) {
    assert.deepEqual(
      localProduct(root, owner),
      products[owner.name],
      'Changed local product - ' + owner.name
    )
  }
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

    const products = Object.fromEntries(
      plan.owners
        .filter((owner) => !owner.source)
        .map((owner) => [owner.name, localProduct(root, owner)])
    )

    fs.writeFileSync(file, JSON.stringify({ scope, tasks, products }), {
      flag: 'wx',
      mode: 0o600
    })
  }

  const record = JSON.parse(fs.readFileSync(file, 'utf8'))

  if (!isDeepStrictEqual(scope, record.scope)) {
    throw new Error('Stale local build evidence')
  }

  validateLocalBuilds(plan, record.tasks)
  if (!first) {
    for (const owner of localBuildPlan(map.workspaceGraph, [workspace.name])
      .owners) {
      verifyLocalProduct(root, owner, record.products)
    }
  }

  return { ...plan, combined: true }
}

export function verifyProductionBuild(command, root, directory, names) {
  const read = (name) =>
    JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'))

  const {
    identity,
    relationshipMap: map,
    relationshipMapDigest
  } = read('scope-evidence')
  const record = read('local-builds')

  assert.equal(identity.repository, 'local')
  assert.equal(map.executionPlan.localOnly, true)
  assert.deepEqual(record.scope, { identity, relationshipMapDigest, names })
  const plan = localBuildPlan(map.workspaceGraph, names)

  validateLocalBuilds(plan, record.tasks)
  const workspace = map.workspaceMatrix.find(
    (w) => 'e2e-production-' + w.artifactId === command.id
  )
  const app = ARTIFACT_APPS.find((a) => a.root === workspace.directory)

  assert.deepEqual(JSON.parse(command.env.ARTIFACT_APPS), [app.id])
  assert.ok(names.includes(workspace.name))
  const owner = plan.owners.find((w) => w.name === workspace.name)

  assert.ok(owner && !owner.source)
  verifyLocalProduct(root, owner, record.products)
}
