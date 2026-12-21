import { producerRoutes } from './preparation.mjs'
import { performance } from 'node:perf_hooks'
import {
  mainSource,
  mainInputs,
  selectMain,
  assertProducer
} from './main-materials.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { digest } from '../planning/identity.mjs'
import { proofLookup } from '../planning/history.mjs'
import { prEvent } from '../planning/events.mjs'
import {
  runtimeInfo,
  planJob,
  planningTimers,
  prepareWorkerTools,
  yarnGroups,
  receivedPlan,
  runWorker,
  verifyJobs,
  output
} from './jobs.mjs'
import {
  resources,
  workerAssets,
  prerequisiteTools,
  verifyMaterials,
  buckets,
  bucket
} from './materials.mjs'
import { transport } from './github.mjs'
import { restoredOrigins } from './material-origins.mjs'
import { makeReceipt } from './receipts.mjs'
import { plannerInputs, verifyPlannerOrigins } from './planner-inputs.mjs'

const root = 'tmp/source'

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

function write(name, body) {
  fs.writeFileSync(
    path.join(root, name),
    gzipSync(JSON.stringify(body), { level: 1 }),
    { flag: 'wx' }
  )
}

// Each isolated test file starts a separate process. Batched file checks
// can cover thousands of paths without incurring that startup cost.
export function largeTestGroups(plan) {
  return plan.groups
    .filter((group) => {
      const tests = group.operations.filter((id) => {
        const { runner } = plan.operations[id].operation

        return runner === 'vitest' || runner === 'supervised'
      })

      return tests.length >= 500
    })
    .map((group) => group.id)
}

async function decide(identity, branch, remote) {
  const timers = planningTimers()
  const { measure } = timers
  let refs = {}
  let shared = {}
  let offers = {}
  const planner = {}
  let index = null
  const plan = await planJob(root, {
    identity,
    measure,

    offers: () => offers,

    async prepare() {
      const prior = await timers.timed('history', () =>
        remote.prior(identity, branch)
      )
      const { history } = prior
      const main = mainSource(remote, identity, history)

      await timers.timed('checkpoint', () => main.prepare())
      const pool = measure('priorMaterials', () =>
        resources(prior.documents, remote)
      )

      return {
        history,

        placementInputs(candidate) {
          refs = pool.select(candidate)
          shared = measure('mainMaterials', () =>
            selectMain(candidate, main.rows(), refs, history)
          )

          offers = { ...shared, ...refs }

          return offers
        },

        ...(await timers.timed('plannerInputs', () =>
          plannerInputs(identity, prior, remote, main, root, measure, planner)
        )),
        archive: pool.archive,
        verifyArchive: pool.verifyArchive
      }
    },

    saveIndex(saved) {
      write('syntax.gz', saved)
      index = saved.digest
    }
  })

  output('large_groups', largeTestGroups(plan))
  const yarn = yarnGroups(plan, offers)

  output('yarn', yarn)
  const data = {
    refs,
    index,
    shared,
    planner,
    yarn
  }

  data.proofs = planProofs(plan, data, remote.proofs)
  console.log('Eligible main materials - ' + Object.keys(shared).length)

  fs.writeFileSync(path.join(root, 'resources.json'), JSON.stringify(data), {
    flag: 'wx'
  })
  output('resources', digest(data))
  output('index', index ?? 'none')
  write('attempt.gz', {
    identity,
    keys: plan.execute.map((id) => [id, plan.operations[id].key])
  })
  console.log(
    JSON.stringify({ planning: timers.report(), transport: remote.metrics })
  )
}

async function finalize(
  plan,
  identity,
  prior,
  remote,
  { index, refs, shared, planner },
  env
) {
  const proof = proofLookup(identity, prior.history)

  for (const id of plan.reused) {
    const item = plan.operations[id]

    assert.deepEqual(proof(item), item.proof, 'Proof changed - ' + id)
  }

  const main = mainSource(remote, identity, prior.history)
  let groups

  async function verifyUsed(inputs) {
    groups = inputs
    const used = new Set(
      groups.flatMap((group) =>
        [
          ...group.restored,
          ...group.effects.filter((e) => e.action === 'restore')
        ].map((e) => e.key)
      )
    )
    const actual = [...used].filter((key) => !refs[key])

    if (!actual.length) {
      return {}
    }

    await main.prepare()
    const trusted = mainInputs(
      remote,
      plan,
      refs,
      prior.history,
      undefined,
      main
    )
    const runs = new Map()

    await remote.prime(producerRoutes(actual.map((key) => trusted[key].run)))

    for (const key of actual) {
      const row = trusted[key]

      assert.ok(row && shared[key])
      assert.deepEqual(row, shared[key])
      if (!runs.has(row.run)) {
        runs.set(row.run, remote.api('actions/runs/' + row.run))
      }

      const producer = runs.get(row.run)

      assertProducer(producer, row, identity)
      remote.entry(producer, row.name)
    }

    return trusted
  }

  const result = await verifyJobs(
    root,
    plan,
    identity,
    env.WORKERS,
    prior.originals,
    verifyUsed
  )
  const materials = verifyMaterials(groups)
  const evidence = makeReceipt(plan, result, groups, materials)

  evidence.origins = restoredOrigins(groups, refs, prior.documents, remote)

  if (index) {
    const parser = read(path.join(root, 'parser.json'))

    assert.equal(digest(parser), env.PARSER_DIGEST)
    evidence.index = index
    evidence.parser = parser
  }

  await verifyPlannerOrigins(
    identity,
    planner,
    evidence.parser,
    prior,
    remote,
    main
  )
  evidence.planner = planner
  await remote.confirm(identity)
  write('evidence.gz', evidence)
  console.log(
    JSON.stringify({
      stamp: evidence.stamp,
      selection: evidence.selection,
      verified: result.outcomes.length,
      transport: remote.metrics
    })
  )
}

export function needsHistory(plan, data) {
  return Boolean(
    Object.keys(data.planner).length ||
    plan.reused.length ||
    plan.execute.some((id) => plan.operations[id].audit?.origins.length) ||
    Object.keys(data.shared).length ||
    Object.values(data.refs).some((r) => r.kind === 'installation')
  )
}

export function planProofs(plan, data, proofs) {
  return proofs.select({
    history: needsHistory(plan, data),
    main: Boolean(
      data.planner.index?.checkpoint || Object.keys(data.shared).length
    )
  })
}

export async function request(env, step) {
  assert.equal(env.GITHUB_EVENT_NAME, 'pull_request')
  const payload = read(env.GITHUB_EVENT_PATH)
  const identity = prEvent(runtimeInfo(env), payload)
  const branch = payload.pull_request.head.ref

  assert.equal(env.GITHUB_REF, 'refs/pull/' + identity.request + '/merge')
  assert.equal(identity.producer, identity.repo + '/.github/workflows/main.yml')
  fs.mkdirSync(root, { recursive: true })
  const remote = transport(root, env)

  const started = performance.now()

  await remote.confirm(identity)
  const confirmed = performance.now()

  if (step === 'plan') {
    await decide(identity, branch, remote)

    return
  }

  const plan = receivedPlan(root, identity, env)
  const data = read(path.join(root, 'resources.json'))

  assert.equal(digest(data), env.RESOURCE_DIGEST)
  if (step === 'worker') {
    const id = env.GROUP_ID
    const worker = workerAssets(
      root,
      id,
      { ...data.shared, ...data.refs },
      remote,
      { builders: prerequisiteTools(plan, id) }
    )

    worker.installations = prepareWorkerTools(
      worker.installations,
      data.yarn.includes(id)
    )
    worker.shared = data.shared
    const ready = performance.now()
    const result = await runWorker(root, plan, id, worker)

    console.log(
      JSON.stringify({
        admissionMs: Math.round(confirmed - started),
        bootstrapMs: Math.round(ready - confirmed),
        transport: remote.metrics
      })
    )
    const saved = new Set(result.materials.map(bucket))

    for (const name of buckets) {
      output(name, String(saved.has(name)))
    }

    return
  }

  assert.equal(step, 'verify')
  remote.proofs.receive(data.proofs)
  await finalize(
    plan,
    identity,
    needsHistory(plan, data) ? await remote.prior(identity, branch) : {},
    remote,
    data,
    env
  )
}

if (import.meta.main) {
  await request(process.env, process.argv[2])
}
