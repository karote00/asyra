import {
  ArtifactUnavailable,
  transfers,
  downloadNow,
  downloadArtifact
} from './transfers.mjs'
import { readAhead, checkpointRoutes } from './preparation.mjs'
import assert from 'node:assert/strict'
import { execFileSync, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import path from 'node:path'
import { checksum } from './archives.mjs'
import { collectPrior } from './receipts.mjs'
import { gunzipSync } from 'node:zlib'
import { currentRequest } from '../planning/events.mjs'

export function verifiedArtifact(run, items, name) {
  const matches = items.filter((row) => row.name === name)

  if (!matches.length) {
    throw new ArtifactUnavailable('Missing artifact - ' + name)
  }

  assert.equal(matches.length, 1, 'Ambiguous artifact - ' + name)
  const [file] = matches

  assert.equal(file.workflow_run.id, run.id)
  assert.equal(file.workflow_run.head_sha, run.head_sha)
  assert.equal(file.workflow_run.repository_id, run.repository.id)
  assert.equal(file.workflow_run.head_repository_id, run.head_repository.id)
  assert.ok(Number.isSafeInteger(file.id) && file.id > 0)
  assert.ok(Number.isSafeInteger(file.size_in_bytes) && file.size_in_bytes > 0)
  assert.match(file.digest, /^sha256:[0-9a-f]{64}$/)

  if (file.expired === true) {
    throw new ArtifactUnavailable('Expired artifact - ' + name)
  }

  assert.equal(file.expired, false)

  return file
}

export function pageRows(api, endpoint, field) {
  const rows = []
  const seen = new Set()
  let count
  const separator = endpoint.includes('?') ? '&' : '?'

  for (let page = 1; ; page++) {
    const result = api(endpoint + separator + 'per_page=100&page=' + page)

    assert.ok(
      Number.isSafeInteger(result.total_count) && Array.isArray(result[field])
    )
    count ??= result.total_count
    assert.equal(result.total_count, count, 'API inventory changed')
    for (const row of result[field]) {
      assert.ok(
        Number.isSafeInteger(row.id) && row.id > 0 && !seen.has(row.id),
        'Missing or repeated API identity'
      )
      seen.add(row.id)
      rows.push(row)
    }

    if (rows.length === count) {
      return rows
    }

    assert.ok(
      rows.length < result.total_count && result[field].length === 100,
      'Incomplete API history'
    )
  }
}

export function downloadVerifier(hash = checksum) {
  const verified = new Map()

  function stamp(zip, asset) {
    const s = fs.lstatSync(zip, { bigint: true })

    assert.ok(
      s.isFile() && s.nlink === 1n && s.size === BigInt(asset.size_in_bytes)
    )

    return [
      asset.id,
      asset.digest,
      s.dev,
      s.ino,
      s.size,
      s.mtimeNs,
      s.ctimeNs
    ].join('/')
  }

  return (zip, asset) => {
    const before = stamp(zip, asset)

    if (verified.get(zip) !== before) {
      assert.equal('sha256:' + hash(zip), asset.digest)
      assert.equal(stamp(zip, asset), before)
      verified.set(zip, before)
    }
  }
}

// Forward a bounded set of small proof archives, never authority. The next
// job still discovers the artifact independently and hashes the exact ZIP
// against its own live GitHub metadata before any extraction.
export function proofTransfer() {
  const limit = 256 * 1024
  const offered = new Map()
  let incoming = {}

  const eligible = (asset) =>
    /^source-(?:main|evidence)-[1-9]\d*$/.test(asset.name)

  return {
    offer(asset, zip) {
      if (
        !eligible(asset) ||
        asset.size_in_bytes > limit ||
        offered.has(asset.id)
      ) {
        return
      }

      offered.set(asset.id, { asset, zip })
    },

    // Discovery may inspect evidence which never reaches a consumer.
    // Charge the byte budget only after the final plan selects a use.
    select({ history, main }) {
      const saved = {}
      let remaining = limit

      for (const { asset, zip } of offered.values()) {
        const used = asset.name.startsWith('source-main-') ? main : history

        if (used && asset.size_in_bytes <= remaining) {
          const bytes = fs.readFileSync(zip)

          assert.equal(bytes.length, asset.size_in_bytes)
          saved[asset.id] = bytes.toString('base64')
          remaining -= bytes.length
        }
      }

      return saved
    },

    receive(values) {
      assert.ok(Buffer.byteLength(JSON.stringify(values)) <= 2 * limit)
      incoming = values
    },

    restore(asset, zip) {
      if (!eligible(asset) || !Object.hasOwn(incoming, asset.id)) {
        return false
      }

      const data = Buffer.from(incoming[asset.id], 'base64')

      assert.equal(data.length, asset.size_in_bytes)
      fs.writeFileSync(zip, data, { flag: 'wx', mode: 0o600 })

      return true
    }
  }
}

// Compare the fields that govern admission, including the timeline of a
// missing producer. A retry must never turn a live conflict into a cutoff.
export function confirmReceipt(run, latest) {
  const binding = (row) => [
    row.id,
    row.run_attempt,
    row.status,
    row.conclusion,
    row.event,
    row.path,
    row.head_sha,
    row.repository.full_name,
    row.head_repository.full_name,
    row.pull_requests?.map((p) => p.number) ?? [],
    row.run_started_at,
    row.updated_at
  ]

  assert.deepEqual(binding(latest), binding(run))
}

export function transport(dir, env, fetchAsset) {
  const verifyDownload = downloadVerifier()
  const proofs = proofTransfer()
  const repo = env.GITHUB_REPOSITORY
  const token = env.GH_TOKEN

  delete env.GH_TOKEN
  assert.match(repo, /^[\w.-]+\/[\w.-]+$/)
  assert.ok(token)
  const root = path.join(dir, 'downloads')

  fs.mkdirSync(root, { recursive: true })

  const metrics = {
    forwarded: 0,
    requests: 0,
    downloads: 0,
    downloadBytes: 0,
    downloadMs: 0
  }
  const cli = {
    PATH: env.PATH,
    HOME: env.HOME,
    GH_TOKEN: token,
    GH_PROMPT_DISABLED: '1'
  }

  const gh = (route) => {
    metrics.requests++

    return execFileSync('gh', ['api', 'repos/' + repo + '/' + route], {
      env: cli,
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024
    })
  }

  const read = (route) => JSON.parse(gh(route))

  const { prime, api } = readAhead(live, read)

  async function live(route) {
    metrics.requests++
    const { stdout } = await promisify(execFile)(
      'gh',
      ['api', 'repos/' + repo + '/' + route],
      { env: cli, maxBuffer: 32 * 1024 * 1024 }
    )

    return JSON.parse(stdout)
  }

  const lists = new Map()

  function entry(run, name) {
    if (!lists.has(run.id)) {
      lists.set(
        run.id,
        pageRows(api, 'actions/runs/' + run.id + '/artifacts', 'artifacts')
      )
    }

    return verifiedArtifact(run, lists.get(run.id), name)
  }

  const { stage, check, receive } = transfers(
    root,
    metrics,
    verifyDownload,
    fetchAsset ?? ((id, fd) => downloadArtifact(repo, cli, id, fd))
  )

  function file(run, name, member, dest) {
    assert.match(member, /^[A-Za-z0-9_-]+\.(?:gz|zip|json)$/)
    const asset = entry(run, name)
    const zip = path.join(root, asset.id + '.zip')

    check(asset.id)
    if (!fs.existsSync(zip) && proofs.restore(asset, zip)) {
      metrics.forwarded++
    } else if (!fs.existsSync(zip)) {
      receive(asset, (id, fd) => downloadNow(repo, cli, id, fd))
    }

    verifyDownload(zip, asset)
    if (env.GITHUB_JOB === 'plan') {
      proofs.offer(asset, zip)
    }

    const args = ['-p', zip, member]

    if (dest) {
      const fd = fs.openSync(dest, 'wx', 0o600)

      try {
        execFileSync('unzip', args, { stdio: ['ignore', fd, 'pipe'] })
      } catch (error) {
        fs.rmSync(dest, { force: true })
        throw error
      } finally {
        fs.closeSync(fd)
      }

      return dest
    }

    return execFileSync('unzip', args, {
      maxBuffer: 256 * 1024 * 1024,
      stdio: 'pipe'
    })
  }

  const json = (run, name, member) =>
    JSON.parse(
      gunzipSync(file(run, name, member), {
        maxOutputLength: 512 * 1024 * 1024
      })
    )

  function readReceipt(run) {
    if (run.conclusion !== 'success') {
      return json(run, 'source-plan-' + run.run_attempt, 'attempt.gz')
    }

    const jobs = pageRows(
      api,
      'actions/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs',
      'jobs'
    )
    const completed = jobs.filter((job) => job.name === 'validate')

    assert.equal(completed.length, 1)
    const [job] = completed

    assert.equal(job.run_id, run.id)
    assert.equal(job.run_attempt, run.run_attempt)
    assert.equal(job.conclusion, 'success')
    const published = job.steps.filter(
      (step) => step.name === 'Publish source evidence'
    )

    assert.ok(published.length === 1 && published[0].conclusion === 'success')

    return json(run, 'source-evidence-' + run.run_attempt, 'evidence.gz')
  }

  function receipt(run) {
    const confirm = () => confirmReceipt(run, read('actions/runs/' + run.id))

    let doc

    try {
      doc = readReceipt(run)
    } catch (error) {
      if (error instanceof ArtifactUnavailable) {
        confirm()
      }

      throw error
    }

    confirm()

    return doc
  }

  async function prior(id, branch) {
    let runs = []

    if (!id.fork) {
      const endpoint =
        'actions/workflows/main.yml/runs?event=pull_request&branch=' +
        encodeURIComponent(branch)

      runs = pageRows(api, endpoint, 'workflow_runs')
      assert.equal(
        runs.filter((r) => r.id === id.run && r.run_attempt === id.attempt)
          .length,
        1,
        'Unrecognized source attempt'
      )
    }

    const latest = runs
      .filter(
        (r) =>
          r.id < id.run &&
          r.conclusion === 'success' &&
          (!r.pull_requests?.length ||
            r.pull_requests.some((p) => p.number === id.request))
      )
      .sort((a, b) => b.id - a.id)[0]

    if (latest && id.attempt === 1) {
      await prime(checkpointRoutes(latest))
    }

    return collectPrior(id, runs, receipt)
  }

  // Never use staged API responses or cached listings for final admission.
  async function reopen(id) {
    const route = 'actions/runs/' + id
    const endpoint = route + '/artifacts'
    const first = endpoint + '?per_page=100&page=1'
    const [run, listing] = await Promise.all([live(route), live(first)])
    const artifacts = pageRows(
      (key) => (key === first ? listing : read(key)),
      endpoint,
      'artifacts'
    )

    return {
      run,

      entry: (name) => verifiedArtifact(run, artifacts, name)
    }
  }

  async function confirm(id) {
    // Independent live reads share a round trip, never a prior admission.
    const [pull, ref, current] = await Promise.all([
      live('pulls/' + id.request),
      live('git/ref/heads/main'),
      live('actions/runs/' + id.run)
    ])
    const target = ref.object.sha

    assert.ok(
      currentRequest(id, pull, target),
      'Live PR, merge commit or main tip changed during validation'
    )

    verifyActiveAttempt(id, current, env, () =>
      pageRows(
        read,
        'actions/runs/' + id.run + '/attempts/' + id.attempt + '/jobs',
        'jobs'
      )
    )
  }

  return {
    api,
    prime,
    stage,
    prior,
    confirm,
    reopen,
    receipt,
    entry,
    file,
    json,
    metrics,
    proofs
  }
}

export function verifyActiveAttempt(id, current, env, list) {
  assert.equal(current.id, id.run)
  assert.equal(current.conclusion, null)
  assert.equal(current.run_attempt, id.attempt)
  assert.equal(current.head_sha, id.head)
  assert.equal(current.event, 'pull_request')
  assert.equal(current.path, '.github/workflows/main.yml')
  if (current.status === 'in_progress') {
    return
  }

  // With max-parallel, the workflow can remain queued while the current
  // matrix job is already running. A queued run alone proves nothing.
  assert.equal(current.status, 'queued')
  const role = env.GITHUB_JOB

  assert.ok(['plan', 'worker', 'validate'].includes(role))
  if (role === 'worker') {
    assert.match(env.GROUP_ID, /^g(?:0|[1-9]\d{0,2})$/)
  }

  const name = role === 'worker' ? 'worker (' + env.GROUP_ID + ')' : role
  const jobs = list().filter((job) => job.name === name)

  assert.equal(jobs.length, 1, 'Missing or duplicate active job - ' + name)
  const [job] = jobs

  assert.equal(job.run_id, id.run)
  assert.equal(job.run_attempt, id.attempt)
  assert.equal(job.head_sha, id.head)
  assert.equal(job.conclusion, null)
  assert.equal(job.status, 'in_progress')
}
