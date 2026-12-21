import { readAhead, prepareBatch, checkpointRoutes } from './preparation.mjs'
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import { execFileSync, execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import path from 'node:path'
import { checksum } from './archives.mjs'
import { collectPrior } from './receipts.mjs'
import { gunzipSync } from 'node:zlib'
import { currentRequest } from '../planning/events.mjs'

export function verifiedArtifact(run, items, name) {
  const matches = items.filter((row) => row.name === name)

  assert.equal(matches.length, 1, 'Missing or ambiguous artifact - ' + name)
  const [file] = matches

  assert.equal(file.expired, false)
  assert.equal(file.workflow_run.id, run.id)
  assert.equal(file.workflow_run.head_sha, run.head_sha)
  assert.equal(file.workflow_run.repository_id, run.repository.id)
  assert.equal(file.workflow_run.head_repository_id, run.head_repository.id)
  assert.ok(Number.isSafeInteger(file.id) && file.id > 0)
  assert.ok(Number.isSafeInteger(file.size_in_bytes) && file.size_in_bytes > 0)
  assert.match(file.digest, /^sha256:[0-9a-f]{64}$/)

  return file
}

export function pageRows(api, endpoint, field) {
  const rows = []
  const separator = endpoint.includes('?') ? '&' : '?'

  for (let page = 1; ; page++) {
    const result = api(endpoint + separator + 'per_page=100&page=' + page)

    assert.ok(
      Number.isSafeInteger(result.total_count) && Array.isArray(result[field])
    )
    rows.push(...result[field])
    if (rows.length === result.total_count) {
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
  const saved = {}
  let incoming = {}
  let remaining = limit

  const eligible = (asset) =>
    /^source-(?:main|evidence)-[1-9]\d*$/.test(asset.name)

  return {
    saved,

    offer(asset, zip) {
      if (
        !eligible(asset) ||
        asset.size_in_bytes > remaining ||
        Object.hasOwn(saved, asset.id)
      ) {
        return
      }

      saved[asset.id] = fs.readFileSync(zip, 'base64')
      remaining -= asset.size_in_bytes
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

export function transport(dir, env) {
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

  const gh = (route, fd) => {
    metrics.requests++

    return execFileSync('gh', ['api', 'repos/' + repo + '/' + route], {
      env: cli,
      stdio: ['ignore', fd ?? 'pipe', 'pipe'],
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

  const pending = new Map()

  async function download(asset) {
    const zip = path.join(root, asset.id + '.zip')
    const fd = fs.openSync(zip, 'wx', 0o600)
    const start = performance.now()

    try {
      metrics.requests++
      await new Promise((resolve, reject) => {
        const child = spawn(
          'gh',
          ['api', 'repos/' + repo + '/actions/artifacts/' + asset.id + '/zip'],
          { env: cli, stdio: ['ignore', fd, 'ignore'] }
        )

        child.once('error', reject)
        child.once('close', (code) =>
          code === 0
            ? resolve()
            : reject(new Error('Artifact download failed - ' + asset.id))
        )
      })
      verifyDownload(zip, asset)
      metrics.downloads++
      metrics.downloadMs += Math.round(performance.now() - start)
      metrics.downloadBytes += asset.size_in_bytes
    } catch (error) {
      fs.rmSync(zip, { force: true })
      throw error
    } finally {
      fs.closeSync(fd)
    }
  }

  async function stage(assets) {
    const byId = new Map(
      assets.filter((a) => !pending.has(a.id)).map((a) => [a.id, a])
    )
    const batch = await prepareBatch(
      byId.keys(),
      (id) => download(byId.get(id)),
      3
    )

    for (const [id, result] of batch) {
      pending.set(id, result)
    }
  }

  function file(run, name, member, dest) {
    assert.match(member, /^[A-Za-z0-9_-]+\.(?:gz|zip|json)$/)
    const asset = entry(run, name)
    const zip = path.join(root, asset.id + '.zip')

    pending.get(asset.id)?.()
    if (!fs.existsSync(zip) && proofs.restore(asset, zip)) {
      metrics.forwarded++
    } else if (!fs.existsSync(zip)) {
      const fd = fs.openSync(zip, 'wx', 0o600)

      try {
        const start = performance.now()

        gh('actions/artifacts/' + asset.id + '/zip', fd)
        metrics.downloads++
        metrics.downloadBytes += asset.size_in_bytes
        metrics.downloadMs += Math.round(performance.now() - start)
      } finally {
        fs.closeSync(fd)
      }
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

  function receipt(run) {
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
    const report = json(
      run,
      'source-evidence-' + run.run_attempt,
      'evidence.gz'
    )
    const latest = read('actions/runs/' + run.id)

    assert.equal(latest.run_attempt, run.run_attempt)
    assert.equal(latest.conclusion, run.conclusion)

    return report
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

    if (latest) {
      await prime(checkpointRoutes(latest))
    }

    return collectPrior(id, runs, receipt)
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
