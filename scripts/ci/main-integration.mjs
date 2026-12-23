import { gzipSync } from 'node:zlib'
import {
  checkpoint,
  originalsForMain,
  syntaxPointer,
  readInventory,
  inventory
} from './hosted/main-materials.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { ARTIFACT_APPS } from '../production-artifact-targets.mjs'
import { gitBytes } from './planning/trees.mjs'
import { digest } from './planning/identity.mjs'
import { verifyReceipt } from './hosted/receipts.mjs'
import { bootstrap, runtimeInfo, output } from './hosted/jobs.mjs'
import { pageRows, transport } from './hosted/github.mjs'
import { planSources } from './planning/sources.mjs'

export { checkpoint }

const git = (...args) => gitBytes(args).toString().trim()

const sha = (s) => /^[a-f0-9]{40}$/.test(s)

const targets = ARTIFACT_APPS.map((a) => a.id)
const workflow = '.github/workflows/main-integration.yml'

export function pendingApps(changes) {
  const pending = new Set()

  for (const row of changes) {
    for (const app of row.apps) {
      assert.ok(targets.includes(app))
      pending.add(app)
    }
  }

  return targets.filter((id) => pending.has(id))
}

function smoke(plan) {
  const required = new Set(plan.required)

  return ARTIFACT_APPS.filter((a) => required.has('build:' + a.root)).map(
    (a) => a.id
  )
}

export function pendingCommits(head, successes, command = git) {
  assert.ok(sha(head))
  const lineage = command(
    'rev-list',
    '--first-parent',
    'refs/remotes/origin/main'
  ).split('\n')

  assert.ok(lineage.every(sha))
  const start = lineage.indexOf(head)
  const covered = new Set(successes)
  const cursor = lineage.findIndex((id) => covered.has(id))

  assert.ok(start >= 0, 'Push outside main')
  assert.ok(cursor >= 0, 'Missing verified main checkpoint')

  return lineage.slice(start, cursor).reverse()
}

export function matchingSource(claim, pull, runs, read, publish) {
  if (
    !pull?.merged_at ||
    pull.merge_commit_sha !== claim.commit ||
    pull.base.repo.full_name !== claim.repo ||
    pull.base.ref !== 'main' ||
    pull.head.repo?.full_name !== claim.repo
  ) {
    return null
  }

  const latest = runs
    .filter(
      (r) =>
        r.head_sha === pull.head.sha &&
        (!r.pull_requests?.length ||
          r.pull_requests.some((pr) => pr.number === pull.number))
    )
    .sort(
      (a, b) =>
        Date.parse(b.run_started_at) - Date.parse(a.run_started_at) ||
        b.id - a.id ||
        b.run_attempt - a.run_attempt
    )[0]

  if (
    !latest ||
    latest.conclusion !== 'success' ||
    latest.status !== 'completed'
  ) {
    return null
  }

  try {
    const { doc, plan } = read(latest)
    const target = {
      ...plan.identity,
      repo: claim.repo,
      request: pull.number,
      policy: claim.policy,
      platform: claim.platform,
      producer: claim.producer,
      fork: false
    }
    const record = verifyReceipt(latest, doc, target)

    assert.deepEqual(plan.identity, record.identity)
    assert.equal(plan.identity.tree, claim.tree)
    assert.equal(doc.stamp, digest(plan))
    const observed = record.outcomes.map((o) => o.id).sort()

    assert.deepEqual([...plan.required, ...plan.prepare].sort(), observed)
    for (const row of record.outcomes) {
      const item = plan.operations[row.id]

      assert.equal(item.key, row.key)
      if (item.proof) {
        assert.equal(row.original, false)
        assert.deepEqual(item.proof, row.proof)
      }
    }

    const apps = smoke(plan)

    publish?.(plan, doc)

    return { base: plan.identity.base, apps }
  } catch {
    return null
  }
}

// A rebase can span several first-parent commits. Consume a span only if
// both its starting commit and final tree match the same proven PR.
export async function selectIntegrations(base, commits, lookup, recover) {
  const chain = [base, ...commits]
  const result = []
  let end = chain.length - 1

  while (end > 0) {
    const commit = chain[end]
    const proof = await lookup(commit)
    const start = proof ? chain.indexOf(proof.base) : -1

    if (start >= 0 && start < end) {
      result.push({
        commit,
        base: proof.base,
        source: 'verified',
        apps: proof.apps
      })
      end = start
    } else {
      const before = chain[end - 1]

      result.push({
        commit,
        base: before,
        source: 'recovered',
        apps: await recover(before, commit)
      })
      end--
    }
  }

  return result.reverse()
}

function lastCheckpoint(remote, info) {
  const { api } = remote
  const endpoint =
    'actions/workflows/main-integration.yml/runs?branch=main&event=push&per_page=100&page='
  const seen = new Set()

  for (let page = 1; ; page++) {
    const runs = api(endpoint + page).workflow_runs

    for (const run of runs) {
      if (run.id === info.run || seen.has(run.head_sha)) {
        continue
      }

      seen.add(run.head_sha)
      if (run.conclusion !== 'success') {
        continue
      }

      const jobs = pageRows(
        api,
        'actions/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs',
        'jobs'
      )

      if (checkpoint(run, jobs, info.repo)) {
        return run
      }

      // The transition can start only at the last independently verified
      // first-parent push. It supplies no PR or operation receipts.
      const anchor = JSON.parse(
        fs.readFileSync('scripts/ci/transition.json', 'utf8')
      )

      if (
        run.id === anchor.run &&
        run.run_attempt === anchor.attempt &&
        run.head_sha === anchor.base &&
        run.repository.full_name === info.repo &&
        run.path === workflow &&
        run.event === 'push' &&
        run.head_branch === 'main' &&
        run.status === 'completed' &&
        jobs.every(
          (j) =>
            j.run_id === run.id &&
            j.run_attempt === run.run_attempt &&
            j.conclusion === 'success'
        ) &&
        digest(jobs.map((j) => [j.id, j.name]).sort()) === anchor.jobs
      ) {
        return { head_sha: run.head_sha }
      }
    }

    if (runs.length < 100) {
      throw new Error('Missing verified main checkpoint')
    }
  }
}

function lookup(remote, info, commit, candidates) {
  const pulls = remote
    .api('commits/' + commit + '/pulls')
    .filter((p) => p.merge_commit_sha === commit && p.merged_at)

  if (pulls.length !== 1) {
    return null
  }

  const [pull] = pulls
  const tree = git('rev-parse', commit + '^{tree}')
  const runs = pageRows(
    remote.api,
    'actions/workflows/main.yml/runs?event=pull_request&head_sha=' +
      pull.head.sha,
    'workflow_runs'
  )

  return matchingSource(
    {
      ...info,
      commit,
      tree,
      producer: info.repo + '/.github/workflows/main.yml'
    },
    pull,
    runs,
    (run) => ({
      doc: remote.receipt(run),
      plan: remote.json(run, 'source-plan-' + run.run_attempt, 'plan.gz')
    }),
    (plan, doc) =>
      candidates.set(commit, {
        rows: originalsForMain(plan, doc, remote),
        syntax: syntaxPointer(plan, doc)
      })
  )
}

async function main(env) {
  assert.equal(env.GITHUB_REF, 'refs/heads/main')
  assert.equal(env.GITHUB_EVENT_NAME, 'push')
  const info = runtimeInfo(env)
  const dir = 'tmp/integration'
  const remote = transport(dir, env)

  const previous = lastCheckpoint(remote, info)
  const cursor = previous.head_sha
  const candidates = new Map()
  const commits = pendingCommits(info.integration, [cursor])
  let ready = false
  const changes = await selectIntegrations(
    cursor,
    commits,
    (commit) => lookup(remote, info, commit, candidates),
    async (base, head) => {
      const identity = {
        ...info,
        event: 'main',
        domain: 'hosted',
        fork: false,
        base,
        head,
        integration: head,
        tree: git('rev-parse', head + '^{tree}')
      }
      const plan = await planSources({
        identity,

        async load() {
          if (!ready) {
            execFileSync('corepack', ['enable'])
            execFileSync('corepack', ['install'])
            bootstrap(dir)
            ready = true
          }

          return import('./planning/compiler.mjs')
        }
      })

      return smoke(plan)
    }
  )
  const apps = pendingApps(changes)
  const fresh = changes
    .filter((row) => row.source === 'verified')
    .reverse()
    .flatMap((row) => candidates.get(row.commit).rows)
  const older = previous.id
    ? readInventory(
        remote,
        info,
        previous,
        git('rev-parse', cursor + '^{tree}')
      ).rows
    : []
  const published = inventory(
    info,
    git('rev-parse', info.integration + '^{tree}'),
    fresh,
    older,
    changes.some(
      (row) => row.source === 'verified' && row.commit === info.integration
    )
      ? candidates.get(info.integration).syntax
      : undefined
  )

  fs.writeFileSync(dir + '/materials.gz', gzipSync(JSON.stringify(published)), {
    flag: 'wx'
  })
  console.log('Main material records - ' + published.rows.length)

  console.log(JSON.stringify({ cursor, head: info.integration, changes, apps }))
  output('post_merge_apps', apps)
}

if (import.meta.main) {
  await main(process.env)
}
