import { ArtifactUnavailable } from './transfers.mjs'
import { restoredInputs } from '../execution/shared-inputs.mjs'
import assert from 'node:assert/strict'
import {
  digest,
  isDigest,
  validateCandidate,
  scope
} from '../planning/identity.mjs'

function exact(values, expected) {
  assert.equal(new Set(values).size, values.length)
  assert.deepEqual([...values].sort(), [...expected].sort())
}

export function makeReceipt(plan, record, groups, materials) {
  assert.deepEqual(record.identity, plan.identity)
  assert.equal(record.conclusion, 'success')
  exact(
    groups.map((g) => g.id),
    plan.groups.map((g) => g.id)
  )
  const stamp = digest(plan)
  const hits = new Set()
  const reports = groups.flatMap((group) => {
    assert.equal(group.status, 'success')
    assert.equal(group.plan, stamp)
    assert.deepEqual(group.identity, plan.identity)
    const restored = restoredInputs(plan, group).map((r) => r.id)

    for (const id of restored) {
      assert.ok(
        plan.prepare.includes(id) &&
          plan.operations[id].operation.runner === 'build' &&
          !hits.has(id)
      )
      hits.add(id)
    }

    exact(
      [...group.reports.map((r) => r.id), ...restored],
      plan.groups.find((g) => g.id === group.id).operations
    )

    return group.reports
  })
  const expected = [...plan.required, ...plan.prepare]

  exact(
    record.outcomes.map((r) => r.id),
    expected
  )
  exact(
    reports.map((r) => r.id),
    plan.execute.filter((id) => !hits.has(id))
  )
  exact(
    record.outcomes.filter((o) => !o.original).map((o) => o.id),
    [...plan.reused, ...hits]
  )
  for (const row of record.outcomes) {
    assert.equal(row.key, plan.operations[row.id].key)
  }

  return {
    version: 1,
    record,
    reports,
    materials,
    stamp,
    selection: digest(record.outcomes.map(({ id, key }) => [id, key]))
  }
}

function runMatches(run, identity, target) {
  validateCandidate(identity)
  assert.equal(identity.event, 'pr')
  assert.ok(!identity.fork && !target.fork)
  assert.deepEqual(scope(identity), scope(target))
  assert.equal(run.repository.full_name, target.repo)
  assert.equal(run.head_repository.full_name, target.repo)
  assert.equal(run.event, 'pull_request')
  assert.equal(run.path, '.github/workflows/main.yml')
  assert.equal(run.id, identity.run)
  assert.equal(run.run_attempt, identity.attempt)
  assert.equal(run.status, 'completed')
  assert.equal(run.head_sha, identity.head)
  assert.match(identity.integration, /^[a-f0-9]{40}$/)
  if (run.pull_requests?.length) {
    assert.deepEqual(
      run.pull_requests.map((p) => p.number),
      [target.request]
    )
  }
}

export function verifyReceipt(run, doc, target) {
  const { record, reports, materials, selection, stamp } = doc

  assert.equal(doc.version, 1)
  assert.ok(isDigest(stamp) && Array.isArray(materials))
  runMatches(run, record.identity, target)
  assert.equal(run.conclusion, 'success')
  assert.equal(record.conclusion, 'success')
  assert.equal(
    selection,
    digest(record.outcomes.map(({ id, key }) => [id, key]))
  )
  const fresh = record.outcomes.filter((o) => o.original)
  const byKey = new Map(reports.map((r) => [r.key, r]))

  exact(
    reports.map((r) => r.key),
    fresh.map((o) => o.key)
  )
  const ids = record.outcomes.map((o) => o.id)
  const keys = record.outcomes.map((o) => o.key)

  assert.equal(new Set(ids).size, ids.length)
  assert.equal(new Set(keys).size, keys.length)
  for (const o of record.outcomes) {
    assert.ok(isDigest(o.key) && isDigest(o.digest))
    assert.equal(o.status, 'passed')
    if (o.original === true) {
      assert.equal(o.proof, undefined)
      const r = byKey.get(o.key)

      assert.equal(r.id, o.id)
      assert.equal(r.status, 'passed')
      assert.equal(digest(r), o.digest)
    } else {
      assert.ok(o.original === false && o.proof.digest === o.digest)
    }
  }

  return record
}

function producerKey({ run, attempt, head, tree }, id, key) {
  return digest([run, attempt, head, tree, id, key])
}

function relevant(target, r) {
  if (
    r.id === target.run ||
    (r.pull_requests?.length &&
      !r.pull_requests.some((p) => p.number === target.request))
  ) {
    return false
  }

  return true
}

// A cutoff is never a producer. Only keep fresh work with a provable
// timeline after a confirmed loss or an authenticated policy change.
function separated(target, run, records, documents) {
  return (
    run.status === 'completed' &&
    run.conclusion === 'success' &&
    run.run_attempt === 1 &&
    run.event === 'pull_request' &&
    run.path === '.github/workflows/main.yml' &&
    run.repository?.full_name === target.repo &&
    run.head_repository?.full_name === target.repo &&
    run.pull_requests?.length === 1 &&
    run.pull_requests[0].number === target.request &&
    records.length > 0 &&
    records.length === documents.length
  )
}

// Read from newest to oldest. An unknown attempt is a history barrier.
// A known failed selection revokes just the operations which could have run.
export function collectPrior(target, runs, read) {
  const reports = new Map()
  const records = []
  const accepted = new Set()
  const documents = []
  let barrier = target.fork || target.attempt !== 1
  const ordered = barrier
    ? []
    : runs
        .filter((r) => relevant(target, r))
        .sort((a, b) => b.id - a.id || b.run_attempt - a.run_attempt)

  const active = runs.find((r) => r.id === target.run)
  let before = active ? Date.parse(active.run_started_at) : Infinity

  for (const [i, run] of ordered.entries()) {
    const start = Date.parse(run.run_started_at)
    const end = Date.parse(run.updated_at)

    // All consumers need the same unambiguous chronology, even when
    // discovery stops at this run without using its verdict.
    if (!(
      run.id < target.run &&
      run.run_attempt === 1 &&
      ordered[i + 1]?.id !== run.id &&
      start > 0 &&
      end >= start &&
      end < before
    )) {
      barrier = true
      break
    }

    before = start
    try {
      const doc = read(run)
      let record

      if (run.conclusion === 'success') {
        const policy = doc.record.identity.policy

        if (policy !== target.policy) {
          assert.ok(isDigest(policy))
          // Authenticate all other scope fields and the full original
          // receipt before distinguishing a policy boundary from tampering.
          verifyReceipt(run, doc, { ...target, policy })
          barrier = !separated(target, run, records, documents)
          break
        }

        record = verifyReceipt(run, doc, target)
        documents.push({ run, doc })
        for (const report of doc.reports) {
          reports.set(
            producerKey(record.identity, report.id, report.key),
            report
          )
        }
      } else {
        runMatches(run, doc.identity, target)
        assert.ok(['failure', 'cancelled'].includes(run.conclusion))
        assert.ok(doc.keys.length)
        record = {
          identity: doc.identity,
          conclusion: run.conclusion,
          outcomes: doc.keys.map(([id, key]) => ({ id, key, status: 'failed' }))
        }
      }

      record = { ...record, order: start }

      accepted.add(record)
      records.push(record)
    } catch (error) {
      barrier = !(
        error instanceof ArtifactUnavailable &&
        separated(target, run, records, documents)
      )
      break
    }
  }

  // Every consumer shares this admission decision, including resource
  // discovery and ordinary aggregate lookup outside the file reducer.
  if (barrier) {
    documents.length = 0
    records.length = 0
    reports.clear()
    accepted.clear()
  }

  const originals = {
    load(proof, id, key) {
      const report = reports.get(producerKey(proof, id, key))

      assert.ok(
        report && digest(report) === proof.digest,
        'Missing original worker evidence'
      )

      return report
    },

    authenticate(proof, report, id, key) {
      return (
        reports.get(producerKey(proof, id, key)) === report &&
        digest(report) === proof.digest
      )
    }
  }

  const history = {
    originals,
    complete: true,
    barrier,
    records,

    authenticate: (r) => accepted.has(r)
  }

  return { originals: { ...originals, history }, documents, history }
}
