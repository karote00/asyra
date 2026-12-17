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
  yarnGroups,
  receivedPlan,
  runWorker,
  verifyJobs,
  output
} from './jobs.mjs'
import { readGroups } from './transfer.mjs'
import {
  resources,
  workerAssets,
  verifyMaterials,
  buckets,
  bucket
} from './materials.mjs'
import { transport } from './github.mjs'
import { makeReceipt } from './receipts.mjs'
import { parserProject } from './parser.mjs'

const root = 'tmp/source'

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

function write(name, body) {
  fs.writeFileSync(
    path.join(root, name),
    gzipSync(JSON.stringify(body), { level: 1 }),
    { flag: 'wx' }
  )
}

function restoreInputs(prior, remote) {
  const builder = prior.documents.find((r) => r.doc.index)

  if (!builder) {
    return {}
  }

  const { run, doc } = builder
  const artifact = 'source-index-' + run.run_attempt

  const load = () => {
    const value = remote.json(run, artifact, 'syntax.gz')

    assert.equal(digest(value.content), doc.index)

    return {
      ...value,

      authenticate: (content) => content === value.content
    }
  }

  const parser = () => {
    const profile = parserProject(
      read('package.json'),
      fs.readFileSync('yarn.lock', 'utf8')
    )

    if (doc.parser?.key !== profile.key) {
      return
    }

    remote.file(
      run,
      'source-plan-' + run.run_attempt,
      'parser.zip',
      path.join(root, 'parser.zip')
    )

    return doc.parser
  }

  return {
    get priorIndex() {
      return load()
    },

    parser
  }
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
  let pool
  let index = null
  const plan = await planJob(root, {
    identity,

    prepare() {
      const prior = remote.prior(identity, branch)

      pool = resources(prior.documents, remote)

      return {
        history: prior.history,
        ...restoreInputs(prior, remote),
        archive: pool.archive,
        verifyArchive: pool.verifyArchive
      }
    },

    saveIndex(saved) {
      write('syntax.gz', saved)
      index = saved.digest
    }
  })
  const refs = pool?.select(plan) ?? {}

  output('yarn', yarnGroups(plan, refs))
  output('large_groups', largeTestGroups(plan))
  const data = { refs, index }

  fs.writeFileSync(path.join(root, 'resources.json'), JSON.stringify(data), {
    flag: 'wx'
  })
  output('resources', digest(data))
  output('index', index ?? 'none')
  write('attempt.gz', {
    identity,
    keys: plan.execute.map((id) => [id, plan.operations[id].key])
  })
}

async function finalize(plan, identity, prior, remote, index, env) {
  const proof = proofLookup(identity, prior.history)

  for (const id of plan.reused) {
    const item = plan.operations[id]

    assert.deepEqual(proof(item), item.proof, 'Proof changed - ' + id)
  }

  const result = await verifyJobs(
    root,
    plan,
    identity,
    env.WORKERS,
    prior.originals
  )
  const groups = readGroups(root, plan)
  const materials = verifyMaterials(groups)
  const evidence = makeReceipt(plan, result, groups, materials)

  if (index) {
    const parser = read(path.join(root, 'parser.json'))

    assert.equal(digest(parser), env.PARSER_DIGEST)
    evidence.index = index
    evidence.parser = parser
  }

  remote.confirm(identity)
  write('evidence.gz', evidence)
  console.log(
    JSON.stringify({
      stamp: evidence.stamp,
      selection: evidence.selection,
      verified: result.outcomes.length
    })
  )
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

  remote.confirm(identity)
  if (step === 'plan') {
    await decide(identity, branch, remote)

    return
  }

  const plan = receivedPlan(root, identity, env)
  const data = read(path.join(root, 'resources.json'))

  assert.equal(digest(data), env.RESOURCE_DIGEST)
  if (step === 'worker') {
    const id = env.GROUP_ID
    const worker = workerAssets(root, id, data.refs, remote)
    const result = await runWorker(root, plan, id, worker)

    const saved = new Set(result.materials.map(bucket))

    for (const name of buckets) {
      output(name, String(saved.has(name)))
    }

    return
  }

  assert.equal(step, 'verify')
  await finalize(
    plan,
    identity,
    plan.reused.length ? remote.prior(identity, branch) : {},
    remote,
    data.index,
    env
  )
}

if (import.meta.main) {
  await request(process.env, process.argv[2])
}
