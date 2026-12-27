import { performance } from 'node:perf_hooks'
import { clock } from '../execution/timings.mjs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { packTree, openTree } from './archives.mjs'
import { runtimeArchive, restoreRuntime } from './runtime.mjs'
import { parserProject, prepareParser } from './parser.mjs'
import { digest, isDigest } from '../planning/identity.mjs'
import { gitBytes, gitSnapshot } from '../planning/trees.mjs'
import { demand } from '../planning/dispatch.mjs'
import { planSources } from '../planning/sources.mjs'
import { probesFor } from '../execution/node-probes.mjs'
import {
  storePlan,
  readPlan,
  storeGroup,
  readGroups,
  verifyWorkerStatus
} from './transfer.mjs'

const read = (file) => fs.readFileSync(file, 'utf8')

export function output(name, value) {
  const body = typeof value === 'string' ? value : JSON.stringify(value)

  assert.ok(body && !/[\r\n]/.test(body))
  fs.appendFileSync(process.env.GITHUB_OUTPUT, name + '=' + body + '\n')
}

export function runtimeInfo(env) {
  assert.equal(env.GITHUB_ACTIONS, 'true')
  assert.equal(process.platform, 'linux')
  assert.equal(process.versions.node, '24.22.3')
  assert.match(env.GITHUB_SHA, /^[a-f0-9]{40}$/)
  const head = gitBytes(['rev-parse', 'HEAD']).toString().trim()

  assert.equal(head, env.GITHUB_SHA)
  const tools = gitBytes([
    'ls-tree',
    '-rz',
    head,
    '--',
    '.github/workflows/main.yml',
    '.github/workflows/main-integration.yml',
    'scripts/ci/main-integration.mjs',
    'scripts/ci/hosted',
    'scripts/ci/execution',
    'scripts/ci/planning',
    'scripts/ci/operations',
    'scripts/ci/naming',
    'scripts/ci/dependency-source.mjs',
    'scripts/ci/lint-files.mjs',
    'scripts/ci/source-test-links.mjs',
    'scripts/security-audit.mjs',
    'scripts/workspace-catalog.mjs'
  ]).toString()

  assert.ok(tools.length)

  return {
    repo: env.GITHUB_REPOSITORY,
    run: Number(env.GITHUB_RUN_ID),
    attempt: Number(env.GITHUB_RUN_ATTEMPT),
    integration: head,
    producer: env.GITHUB_WORKFLOW_REF.split('@')[0],
    policy: digest(tools),
    platform: [env.ImageOS, process.arch, process.version].join('-')
  }
}

// Only the plan job needs to install the two locked parser roots. Workers
// reopen the same bytes. No step falls back to the checkout's node_modules.
export function bootstrap(
  dir,
  prior,
  project = parserProject(JSON.parse(read('package.json')), read('yarn.lock'))
) {
  const cwd = path.resolve(dir, 'parser')
  const archive = path.resolve(dir, 'parser.zip')
  const folder = path.join(cwd, 'node_modules')

  if (prior) {
    assert.equal(prior.key, project.key)
    fs.mkdirSync(cwd)
    openTree(archive, folder, prior.checksum, prior.tree)
  }

  const runtime = prepareParser(cwd, project, { prior })

  runtime.checksum = prior?.checksum ?? packTree(folder, archive)

  fs.symlinkSync(
    path.join(cwd, 'node_modules'),
    path.resolve('node_modules'),
    'dir'
  )
  console.log(
    'Parser ' + runtime.action + ' - ' + runtime.tree.bytes + ' bytes'
  )

  return runtime
}

// Checkout uses a partial clone. Fetch the exact missing blobs together,
// without changing any remote-tracking ref or persisting credentials.
export function hydrate(oids, git = gitBytes) {
  assert.ok(oids.length && oids.every((oid) => /^[0-9a-f]{40}$/.test(oid)))
  // Match Git's on-demand partial clone fetch. Advertising the merge commit
  // as a common ancestor can suppress its still-missing blobs on the server.
  git(
    [
      '-c',
      'fetch.negotiationAlgorithm=noop',
      'fetch',
      '--quiet',
      '--no-tags',
      '--no-recurse-submodules',
      '--no-write-fetch-head',
      '--no-auto-maintenance',
      '--filter=blob:none',
      '--stdin',
      'origin'
    ],
    oids.join('\n') + '\n'
  )
}

// Nested planning spans are exclusive. Loading modules and other unmeasured
// controller work are included only in the end-to-end clock.
export function planningTimers(now = performance.now.bind(performance)) {
  const start = now()
  const calls = {}
  const exclusiveMs = {}
  let active

  function begin(name) {
    const previous = active
    const span = { children: 0 }
    const from = now()

    active = span

    return () => {
      const elapsed = now() - from

      active = previous
      if (previous) {
        previous.children += elapsed
      }

      calls[name] = (calls[name] ?? 0) + 1
      exclusiveMs[name] = (exclusiveMs[name] ?? 0) + elapsed - span.children
    }
  }

  function report() {
    return {
      elapsedMs: Math.round(now() - start),
      exclusiveMs: Object.fromEntries(
        Object.entries(exclusiveMs).map(([key, v]) => [key, Math.round(v)])
      ),
      calls: { ...calls }
    }
  }

  function measure(name, fn) {
    const finish = begin(name)

    try {
      return fn()
    } finally {
      finish()
    }
  }

  async function timed(name, fn) {
    const finish = begin(name)

    try {
      return await fn()
    } finally {
      finish()
    }
  }

  return { measure, timed, report }
}

function enableYarn() {
  execFileSync('corepack', ['enable'])
  execFileSync('corepack', ['install'])
}

export function prepareWorkerTools(store, ready, enable = enableYarn) {
  return {
    ...store,

    restore(...args) {
      const hit = store.restore(...args)

      if (!hit && !ready) {
        enable()
        ready = true
      }

      return hit
    }
  }
}

export async function planJob(dir, options) {
  let runtime
  const { measure } = options
  const metrics = { fetched: 0, bytes: 0, parsed: 0, reused: 0 }
  const plan = await planSources({
    ...options,

    git: (...args) => measure('git', () => gitBytes(...args)),

    hydrate: (oids) => measure('hydrate', () => hydrate(oids)),

    async load(configured) {
      const prior = configured.parser?.()

      if (!prior && configured.identity.event === 'pr') {
        measure('corepack', enableYarn)
      }

      runtime = measure('parser', () =>
        bootstrap(dir, prior, configured.profile)
      )

      return import('../planning/compiler.mjs')
    },

    observe({ bytes }) {
      metrics.fetched++
      metrics.bytes += bytes
    },

    observeSyntax({ reused }) {
      if (reused) {
        metrics.reused++
      } else {
        metrics.parsed++
      }
    }
  })
  const token = measure('storePlan', () => storePlan(dir, plan))

  if (runtime) {
    runtime.worker = measure('storeRuntime', () =>
      runtimeArchive(dir, path.join(dir, 'parser', 'node_modules'))
    )
    fs.writeFileSync(path.join(dir, 'parser.json'), JSON.stringify(runtime), {
      flag: 'wx'
    })
    output('runtime', digest(runtime))
    output('parser', runtime.action)
  }

  output('token', token)
  output('groups', token.groups)
  console.log(
    JSON.stringify({
      identity: plan.identity,
      metrics,
      required: plan.required.length,
      reused: plan.reused.length,
      fileAudits: plan.execute.flatMap((id) => {
        const { audit } = plan.operations[id]

        return audit
          ? [
              {
                id,
                subjects: audit.keys.length,
                reused: audit.origins.reduce(
                  (n, row) => n + row.files.length,
                  0
                )
              }
            ]
          : []
      }),
      executions: plan.execute.length,
      groups: token.groups.length,
      placement: plan.groups.map((g) => ({
        id: g.id,
        operations: g.operations.length,
        units: demand(g.operations, plan.operations, options.offers?.())
      }))
    })
  )

  return plan
}

export function yarnGroups(plan, refs) {
  return plan.groups
    .filter((group) =>
      group.operations.some((id) => {
        const { operation, tools, key } = plan.operations[id]

        if (operation.runner === 'build' && refs[key]?.kind === 'build') {
          return false
        }

        return (
          operation.runner === 'audit' ||
          (operation.runner === 'node' &&
            probesFor(operation.args[1])?.includes('yarn-version')) ||
          tools.some((key) => refs[key]?.kind !== 'installation')
        )
      })
    )
    .map((group) => group.id)
}

export function receivedPlan(dir, identity, env) {
  const plan = readPlan(dir, JSON.parse(env.PLAN_TOKEN), identity)

  if (env.PARSER_DIGEST) {
    const prior = JSON.parse(read(path.join(dir, 'parser.json')))

    assert.equal(env.PARSER_DIGEST, digest(prior))
    const project = parserProject(
      JSON.parse(read('package.json')),
      read('yarn.lock')
    )

    assert.equal(project.key, prior.key)
    restoreRuntime(dir, prior.worker, path.resolve('node_modules'))
  } else {
    assert.deepEqual(plan.required, [])
    assert.deepEqual(plan.groups, [])
  }

  return plan
}

export async function runWorker(dir, plan, id, adapters = {}) {
  const started = clock()
  const { executeGroup } = await import('../execution/group.mjs')
  const checkout = plan.resources.find((item) => item.kind === 'checkout')
  const group = plan.groups.find((row) => row.id === id)

  assert.ok(checkout && group && isDigest(checkout.key))
  const tree = gitSnapshot(new Map(Object.entries(checkout.entries)), {
    hydrate
  })

  // Child permissions and symlinks must not depend on the child's cwd.
  assert.match(id, /^g\d+$/)
  const parent = path.resolve(dir, 'execution')

  fs.mkdirSync(parent)

  try {
    const result = await executeGroup(plan, id, {
      ...adapters,
      parent,

      prefetch(files) {
        tree.prefetch(
          [...files].filter(
            (file) => !adapters.objects?.has(checkout.entries[file].oid)
          )
        )
      },

      source: tree.bytes
    })

    if (adapters.finish) {
      result.materials = adapters.finish()
    }

    storeGroup(dir, plan, result)
    console.log(
      JSON.stringify({
        id,
        operations: group.operations.length,
        workerMs: clock() - started,
        slots: result.timing.slots,
        cpus: result.timing.cpus,
        memoryBytes: result.timing.memoryBytes,
        resources: result.timing.resources,
        elapsedMs: result.timing.elapsedMs,
        preparationMs: result.timing.preparationMs,
        commandMs: result.timing.commands.reduce((n, row) => n + row.ms, 0),
        installationMs: result.timing.tools.reduce((n, row) => n + row.ms, 0),
        restores: result.restored.length,
        objects: result.objects.length,
        bytes: result.objects.reduce((n, obj) => n + obj.bytes, 0),
        processes: result.launches.length,
        installations: result.effects.map((r) => r.action)
      })
    )

    return result
  } finally {
    const cleaning = clock()

    fs.rmSync(parent, { recursive: true, force: true })
    console.log(JSON.stringify({ id, cleanupMs: clock() - cleaning }))
  }
}

export async function verifyJobs(
  dir,
  plan,
  current,
  workerStatus,
  originals,
  selectShared
) {
  verifyWorkerStatus(plan, workerStatus)
  const groups = readGroups(dir, plan)
  const shared = await selectShared?.(groups)

  assert.deepEqual(plan.identity, current)
  if (!plan.required.length) {
    for (const key of ['execute', 'prepare', 'groups', 'reused', 'resources']) {
      assert.deepEqual(plan[key], [])
    }

    assert.deepEqual(Object.keys(plan.operations), [])

    return { identity: current, outcomes: [], conclusion: 'success' }
  }

  const { collectGroups } = await import('../execution/group.mjs')
  const accepted = collectGroups(plan, groups, {
    current,
    originals,
    shared,

    authenticate: (row) => groups.includes(row)
  })

  console.log(
    JSON.stringify({
      originals: accepted.outcomes.filter((row) => row.original).length,
      accepted: accepted.outcomes.length
    })
  )

  return accepted
}
