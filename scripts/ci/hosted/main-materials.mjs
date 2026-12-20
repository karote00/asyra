import assert from 'node:assert/strict'
import { digest, isDigest } from '../planning/identity.mjs'
import { gitBytes } from '../planning/trees.mjs'
import { pageRows } from './github.mjs'
import { payload } from './materials.mjs'

const workflow = '.github/workflows/main-integration.yml'

export function checkpoint(run, jobs, repo) {
  if (
    run.path !== workflow ||
    run.event !== 'push' ||
    run.head_branch !== 'main' ||
    run.repository?.full_name !== repo ||
    run.head_repository?.full_name !== repo ||
    run.status !== 'completed' ||
    run.conclusion !== 'success' ||
    !/^[a-f0-9]{40}$/.test(run.head_sha) ||
    !jobs.every((j) => j.run_id === run.id && j.run_attempt === run.run_attempt)
  ) {
    return false
  }

  const success = (name) =>
    jobs.filter((j) => j.name === name && j.conclusion === 'success').length ===
    1

  const integration = jobs.filter(
    (j) => j.name.split(' / ')[0] === 'post-merge-integration'
  )

  return (
    success('scope') &&
    success('checkpoint') &&
    integration.length === 1 &&
    ['success', 'skipped'].includes(integration[0].conclusion)
  )
}

// Only original outputs from a verified merged receipt can enter the index.
// No objects, parser state, test results or re-issued proofs are published.
export function originalsForMain(plan, doc) {
  const { repo, head, run, attempt, tree } = plan.identity
  const reports = new Map(doc.reports.map((r) => [r.key, r]))
  const resources = new Map(plan.resources.map((r) => [r.key, r]))
  const originals = new Map(
    doc.record.outcomes.filter((o) => o.original).map((o) => [o.key, o])
  )
  const rows = []

  for (const material of doc.materials) {
    const { kind, key, group, checksum, bytes, members } = material

    if (kind === 'objects') {
      continue
    }

    assert.ok([key, checksum, material.digest].every(isDigest))
    const row = {
      ...material,
      repo,
      run,
      attempt,
      head,
      tree,
      name: payload(attempt, group, material)
    }

    if (kind === 'build') {
      const report = reports.get(key)

      assert.equal(report.id, material.id)
      assert.equal(plan.operations[material.id].operation.runner, 'build')
      assert.deepEqual(report.observed.output, {
        digest: material.digest,
        bytes,
        members
      })
      row.report = report
      row.proof = digest(report)
      assert.equal(originals.get(key).digest, row.proof)
    } else {
      assert.equal(kind, 'installation')
      const record = resources.get(key)

      assert.ok(['tools', 'installation'].includes(record.kind))
      assert.equal(material.identity, digest(record))
    }

    rows.push(row)
  }

  return rows
}

function stamp({ repo, policy, platform }, head, tree, run, attempt) {
  return { repo, policy, platform, head, tree, run, attempt }
}

export function inventory(info, tree, fresh, previous) {
  const keys = new Set()
  const rows = []
  let size = 0

  // Bound both the metadata size and the number of generations retained.
  for (const row of [
    ...fresh.map((item) => ({ ...item, age: 0 })),
    ...previous.map((item) => ({ ...item, age: item.age + 1 }))
  ]) {
    if (row.age >= 32 || keys.has(row.key)) {
      continue
    }

    const bytes = Buffer.byteLength(JSON.stringify(row))

    if (bytes + size > 8 * 1024 * 1024) {
      continue
    }

    keys.add(row.key)
    size += bytes
    rows.push(row)
    if (rows.length === 512) {
      break
    }
  }

  return {
    stamp: stamp(info, info.integration, tree, info.run, info.attempt),
    rows
  }
}

export function readInventory(remote, info, run, tree) {
  try {
    const doc = remote.json(
      run,
      'source-main-' + run.run_attempt,
      'materials.gz'
    )

    assert.deepEqual(
      doc.stamp,
      stamp(info, run.head_sha, tree, run.id, run.run_attempt)
    )
    assert.ok(Array.isArray(doc.rows) && doc.rows.length <= 512)

    return doc.rows
  } catch {
    return []
  }
}

export function selectMain(plan, rows, refs, history) {
  const { identity } = plan

  if (
    identity.fork ||
    identity.event !== 'pr' ||
    identity.attempt !== 1 ||
    !history?.complete ||
    history.barrier
  ) {
    return {}
  }

  const failures = new Set(
    history.records.flatMap((record) =>
      record.conclusion === 'success'
        ? []
        : record.outcomes.map((item) => item.key)
    )
  )
  const index = new Map(rows.map((row) => [row.key, row]))
  const selected = {}

  for (const id of plan.prepare) {
    const item = plan.operations[id]
    const row = index.get(item.key)

    if (
      !row ||
      refs[item.key] ||
      failures.has(item.key) ||
      row.repo !== identity.repo
    ) {
      continue
    }

    if (
      item.status === 'execute' &&
      item.operation.runner === 'build' &&
      row.kind === 'build' &&
      row.id === id &&
      row.report?.key === item.key &&
      row.proof === digest(row.report)
    ) {
      selected[item.key] = row
    }
  }

  for (const record of plan.resources) {
    const row = index.get(record.key)

    if (!row || refs[record.key] || row.repo !== identity.repo) {
      continue
    }

    if (
      ['tools', 'installation'].includes(record.kind) &&
      row.kind === 'installation' &&
      row.identity === digest(record)
    ) {
      selected[record.key] = row
    }
  }

  return selected
}

// Require the exact base commit and a complete main workflow. A stale or
// unavailable checkpoint is a cold request. Never search unmerged branches.
export function mainInputs(
  remote,
  plan,
  refs,
  history,
  treeOf = (head) =>
    gitBytes(['rev-parse', head + '^{tree}'])
      .toString()
      .trim()
) {
  const { identity } = plan

  if (
    identity.fork ||
    !history ||
    history.barrier ||
    identity.attempt !== 1 ||
    (!plan.prepare.length &&
      !plan.resources.some(
        (row) => ['tools', 'installation'].includes(row.kind) && !refs[row.key]
      ))
  ) {
    return {}
  }

  try {
    const runs = remote.api(
      'actions/workflows/main-integration.yml/runs?branch=main&event=push&head_sha=' +
        identity.base
    ).workflow_runs
    const run = runs[0]

    assert.equal(run.head_sha, identity.base)
    const jobs = pageRows(
      remote.api,
      'actions/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs',
      'jobs'
    )

    assert.ok(checkpoint(run, jobs, identity.repo))

    return selectMain(
      plan,
      readInventory(remote, identity, run, treeOf(identity.base)),
      refs,
      history
    )
  } catch {
    return {}
  }
}
