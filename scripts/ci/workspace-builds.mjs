import { workspaceDispatch } from './workspace-reuse.cjs'
import { checkHistoryDigest, runtime } from './check-reuse.cjs'
import { admittedIdentity } from './check-receipts.cjs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { gzipSync, gunzipSync } from 'node:zlib'
import { requireHostedPlan } from './pull-request-policy.cjs'
import { buildGroups } from './workspace-resources.cjs'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')

const bundle = 'tmp/ci-builds/outputs.json.gz'

export function runtimeIdentity(environment) {
  return {
    repository: environment.CI_SCOPE_REPOSITORY ?? '',
    base: environment.CI_SCOPE_BASE ?? '',
    head: environment.CI_SCOPE_HEAD ?? '',
    integration: environment.CI_SCOPE_INTEGRATION ?? '',
    run: environment.CI_SCOPE_RUN ?? '',
    attempt: environment.CI_SCOPE_ATTEMPT ?? ''
  }
}

export function verifyScope(evidence, identity, mapDigest) {
  if (
    evidence.version !== 2 ||
    !admittedIdentity(evidence.identity, identity)
  ) {
    throw new Error('Workspace evidence identity does not match this execution')
  }

  if (
    evidence.relationshipMapDigest !== mapDigest ||
    sha256(JSON.stringify(evidence.relationshipMap)) !== mapDigest
  ) {
    throw new Error('Workspace evidence relationship digest does not match')
  }
}

// --only is safe only when every dependency of every selected task was built.
// Reject a graph change instead of silently skipping an undeclared prerequisite.
export function buildPlan(
  { relationshipMap: map, identity, relationshipMapDigest },
  tasks
) {
  const { builds: names, combined } = buildGroups(map)

  if (!names.length) {
    return null
  }

  requireHostedPlan(map.executionPlan)
  if (map.executionPlan.unknownRelations.length) {
    throw new Error('Unknown workspace build relations')
  }

  const graph = new Map(map.workspaceGraph.map((w) => [w.name, w]))

  const taskOf = (w) => w.name + '#' + w.buildTask

  const selected = new Set([
    ...names,
    ...map.workspaceMatrix.map((w) => w.name)
  ])

  for (const name of selected) {
    const entry = graph.get(name)
    const key = taskOf(entry)
    const task = tasks[key]
    const parents = entry.dependencies.map((parent) => graph.get(parent))

    if (
      !/^@asyra\/[a-z0-9-]+#(?:build(?::[a-z0-9-]+)?|react:build)$/.test(key) ||
      !/^(?:apps|packages|sdk|tools)\/[a-z0-9-]+$/.test(entry.directory) ||
      !isDeepStrictEqual(task?.outputs, ['dist/**']) ||
      parents.some((p) => !p || (p.buildTask && !names.includes(p.name))) ||
      !isDeepStrictEqual(
        [...(task.dependsOn ?? [])].sort(),
        parents
          .filter((p) => p.buildTask)
          .map(taskOf)
          .sort()
      )
    ) {
      throw new Error('Invalid workspace build graph for ' + key)
    }
  }

  return {
    identity,
    relationshipMapDigest,
    ...(combined ? { combined } : {}),
    runtime: [process.version, process.platform, process.arch],
    owners: names.map((name) => {
      const w = graph.get(name)

      return { name, directory: w.directory, task: taskOf(w) }
    })
  }
}

export function buildArguments(plan, workspace) {
  if (plan?.owners.some((w) => w.name === workspace.name)) {
    return []
  }

  return [
    'turbo',
    'run',
    workspace.buildTask,
    '--filter=' + workspace.name,
    '--concurrency=2',
    ...(plan ? ['--only'] : [])
  ]
}

function outputDirectory(root, owner) {
  const workspace = path.join(root, owner.directory)

  if (
    fs.realpathSync(workspace) !==
    path.join(fs.realpathSync(root), owner.directory)
  ) {
    throw new Error('Unexpected workspace link')
  }

  return path.join(workspace, 'dist')
}

export function readOutputs(root, owner, contents = true) {
  const dir = outputDirectory(root, owner)

  if (!fs.lstatSync(dir).isDirectory()) {
    throw new Error('Invalid output directory')
  }

  const files = []

  for (const item of fs.readdirSync(dir, {
    recursive: true,
    withFileTypes: true
  })) {
    if (item.isDirectory()) {
      continue
    }

    if (!item.isFile()) {
      throw new Error('Invalid build output')
    }

    const file = path.join(item.parentPath, item.name)

    files.push([
      path.relative(dir, file),
      contents ? fs.readFileSync(file, 'base64') : null
    ])
  }

  if (!files.length) {
    throw new Error('Empty build output for ' + owner.name)
  }

  return files
}

export function packOutputs(plan, root) {
  const outputs = plan.owners.map((owner) => readOutputs(root, owner))

  return gzipSync(JSON.stringify({ plan, outputs }), { level: 1 })
}

export function restoreOutputs(plan, buffer, digest, root) {
  if (!digest || sha256(buffer) !== digest) {
    throw new Error('Invalid workspace build digest')
  }

  const payload = JSON.parse(gunzipSync(buffer))

  if (
    !isDeepStrictEqual(payload.plan, plan) ||
    payload.outputs?.length !== plan.owners.length
  ) {
    throw new Error('Invalid workspace build identity or output set')
  }

  const destinations = plan.owners.map((owner, index) => {
    const dir = outputDirectory(root, owner)

    if (fs.existsSync(dir)) {
      throw new Error('Workspace outputs already exist for ' + owner.name)
    }

    const files = payload.outputs[index]

    if (!Array.isArray(files) || !files.length) {
      throw new Error('Missing build files')
    }

    for (const [file, data] of files) {
      if (
        !file ||
        file.includes('\\') ||
        file
          .split('/')
          .some((part) => !part || part === '.' || part === '..') ||
        typeof data !== 'string'
      ) {
        throw new Error('Invalid build path or contents')
      }
    }

    return dir
  })

  for (const [index, dir] of destinations.entries()) {
    for (const [file, data] of payload.outputs[index]) {
      const output = path.join(dir, file)

      fs.mkdirSync(path.dirname(output), { recursive: true })
      fs.writeFileSync(output, data, { encoding: 'base64', flag: 'wx' })
    }
  }
}

function readPlan(evidence) {
  return buildPlan(
    { ...evidence, relationshipMap: workspaceDispatch(evidence).map },
    JSON.parse(fs.readFileSync('turbo.json', 'utf8')).tasks
  )
}

export function buildPrerequisites(
  plan,
  root,
  run = execFileSync,
  only = false
) {
  if (plan.owners.some((w) => fs.existsSync(outputDirectory(root, w)))) {
    throw new Error('Workspace outputs already exist before build')
  }

  run(
    'yarn',
    [
      'turbo',
      'run',
      ...plan.owners.map((w) => w.task),
      '--concurrency=2',
      ...(only ? ['--only'] : [])
    ],
    { cwd: root, stdio: 'inherit' }
  )

  for (const owner of plan.owners) {
    const dir = outputDirectory(root, owner)

    if (!fs.lstatSync(dir).isDirectory() || !fs.readdirSync(dir).length) {
      throw new Error('Missing output for ' + owner.name)
    }
  }
}

export function prepareBuilds(evidence, digest, root, workspace, combined) {
  const plan =
    evidence.identity.repository === 'local' ||
    evidence.relationshipMap.executionPlan.cadence !== 'change'
      ? null
      : readPlan(evidence)

  if (Boolean(plan?.combined) !== combined) {
    throw new Error('Invalid combined build selection')
  }

  if (plan?.combined) {
    if (digest || workspace.name !== plan.combined) {
      throw new Error('Invalid combined build selection')
    }

    buildPrerequisites(plan, root)
  } else if (plan) {
    restoreOutputs(plan, fs.readFileSync(bundle), digest, root)
  } else if (digest) {
    throw new Error('Unexpected workspace build digest')
  }

  return plan
}

// A previous result is enough until another owner needs its files. Verify
// the old archive before projecting just the still-valid prerequisites.
export function restorePrerequisites(
  plan,
  prior,
  data,
  root,
  environment = runtime()
) {
  if (
    !prior ||
    !data ||
    !environment ||
    prior.environment !== environment ||
    sha256(data) !== prior.digest
  ) {
    return []
  }

  const payload = JSON.parse(gunzipSync(data))
  const source = payload.plan

  if (
    !isDeepStrictEqual(source.identity, prior.identity) ||
    source.relationshipMapDigest !== prior.relationshipMapDigest ||
    !isDeepStrictEqual(source.runtime, plan.runtime) ||
    !Array.isArray(source.owners) ||
    source.owners.length !== payload.outputs?.length
  ) {
    return []
  }

  const selected = plan.owners.filter((w) => prior.owners.includes(w.name))

  if (!selected.length) {
    return []
  }

  const outputs = selected.map((w) => {
    const index = source.owners.findIndex((o) => isDeepStrictEqual(o, w))

    if (index < 0) {
      throw new Error('Missing verified prerequisite')
    }

    return payload.outputs[index]
  })
  const subset = { ...plan, owners: selected }
  const bytes = gzipSync(JSON.stringify({ plan: subset, outputs }))

  restoreOutputs(subset, bytes, sha256(bytes), root)

  return selected.map((w) => w.name)
}

export function completeBuilds(plan, root, restored, run = execFileSync) {
  if (!restored.length) {
    return buildPrerequisites(plan, root, run)
  }

  const tasks = JSON.parse(
    fs.readFileSync(path.join(root, 'turbo.json'), 'utf8')
  ).tasks
  const remaining = plan.owners.filter((w) => !restored.includes(w.name))
  const done = new Set(
    plan.owners.filter((w) => restored.includes(w.name)).map((w) => w.task)
  )

  // --only prevents Turbo from walking back into restored parents. Execute
  // each topological level once, after its verified parents exist on disk.
  while (done.size < plan.owners.length) {
    const next = remaining.filter(
      (w) =>
        !done.has(w.task) && tasks[w.task].dependsOn.every((t) => done.has(t))
    )

    if (!next.length) {
      throw new Error('Incomplete prerequisite graph')
    }

    buildPrerequisites({ ...plan, owners: next }, root, run, true)
    for (const w of next) {
      done.add(w.task)
    }
  }
}

function main(env) {
  const evidence = JSON.parse(
    fs.readFileSync(env.CI_SCOPE_EVIDENCE_FILE, 'utf8')
  )

  verifyScope(evidence, runtimeIdentity(env), env.CI_RELATIONSHIP_MAP_DIGEST)
  checkHistoryDigest(evidence, env.CI_CHECK_HISTORY)
  const plan = readPlan(evidence)

  if (
    env.GITHUB_EVENT_NAME !== 'pull_request' ||
    !plan ||
    plan.combined ||
    evidence.relationshipMap.executionPlan.unknownRelations.length
  ) {
    throw new Error('No admitted shared workspace builds')
  }

  const root = process.cwd()

  const prior = workspaceDispatch(evidence).bundle
  const archive = 'tmp/previous-builds/outputs.json.gz'
  const restored = restorePrerequisites(
    plan,
    prior,
    prior && fs.existsSync(archive) ? fs.readFileSync(archive) : null,
    root
  )

  completeBuilds(plan, root, restored)
  console.log(
    JSON.stringify({
      restored,
      compiled: plan.owners
        .filter((w) => !restored.includes(w.name))
        .map((w) => w.name)
    })
  )
  const data = packOutputs(plan, root)

  fs.mkdirSync(path.dirname(bundle), { recursive: true })
  fs.writeFileSync(bundle, data, { flag: 'wx' })
  fs.appendFileSync(
    env.GITHUB_OUTPUT,
    'digest=' + sha256(data) + '\n' + 'environment=' + (runtime() ?? '') + '\n'
  )
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  main(process.env)
}
