import assert from 'node:assert/strict'
import test from 'node:test'
import { identity, ref } from './plan-examples.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { proofLookup } from '../../ci/planning/history.mjs'
import { fileOrigins } from '../../ci/planning/file-results.mjs'
import {
  collectPrior,
  makeReceipt,
  verifyReceipt
} from '../../ci/hosted/receipts.mjs'

const current = digest('current')
const priorPolicy = digest('prior')
const target = { ...identity(6), policy: current }
const operation = { id: 'test:source' }
const id = operation.id

const time = (n) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString()

function success(n, policy = current) {
  const who = { ...identity(n), integration: ref('merge' + n), policy }
  const key = digest([policy, 'operation', n])
  const report = {
    id,
    key,
    status: 'passed',
    observed: { checked: [digest(n)] }
  }
  const outcome = {
    id,
    key,
    original: true,
    status: 'passed',
    digest: digest(report)
  }
  const plan = {
    identity: who,
    required: [id],
    prepare: [],
    execute: [id],
    reused: [],
    groups: [{ id: 'g0', operations: [id] }],
    operations: { [id]: { key } }
  }
  const group = {
    id: 'g0',
    plan: digest(plan),
    identity: who,
    status: 'success',
    effects: [],
    reports: [report]
  }
  const doc = makeReceipt(
    plan,
    { identity: who, conclusion: 'success', outcomes: [outcome] },
    [group],
    []
  )
  const repo = { full_name: who.repo }
  const run = {
    id: n,
    run_attempt: 1,
    head_sha: who.head,
    event: 'pull_request',
    path: '.github/workflows/main.yml',
    status: 'completed',
    conclusion: 'success',
    repository: repo,
    head_repository: repo,
    pull_requests: [{ number: who.request }],
    run_started_at: time(2 * n),
    updated_at: time(2 * n + 1)
  }

  return { run, doc, key }
}

function history(rows, request = target) {
  const reads = []
  const result = collectPrior(
    request,
    rows.map((r) => r.run),
    (r) => {
      reads.push(r.id)

      return rows.find((x) => x.run === r).doc
    }
  )

  return { ...result, reads, proof: proofLookup(request, result.history) }
}

test('a verified policy change isolates its entire past and allows fresh independent members to accumulate', () => {
  const first = success(1)
  const other = success(2, priorPolicy)
  const next = success(3)
  const later = success(4)

  assert.throws(() => verifyReceipt(other.run, other.doc, target))
  const before = history([first, other])

  assert.equal(before.history.barrier, true)
  assert.equal(before.documents.length, 0)
  for (const rows of [
    [next, other, first],
    [first, next, later, other]
  ]) {
    const accepted = history(rows)

    assert.equal(accepted.history.barrier, false)
    const expected = rows.length === 3 ? [3] : [4, 3]

    assert.deepEqual(accepted.reads, [...expected, 2])
    assert.deepEqual(
      accepted.documents.map((x) => x.run.id),
      expected
    )
    for (const older of [first, other]) {
      assert.equal(accepted.proof({ operation, key: older.key }), null)
    }

    const hits = fileOrigins(
      target,
      accepted.history,
      accepted.proof,
      operation,
      [1, 2, 3, 4].map((n) => digest(n)),
      digest('next')
    )

    assert.deepEqual(
      hits.map((h) => h.source.run),
      expected
    )
    assert.deepEqual(
      hits.flatMap((h) => h.files),
      expected.map((n) => digest(n))
    )
  }
})

test('a policy mismatch is never a waiver for invalid history or an ambiguous cutoff', () => {
  for (const damage of [
    (a) => a.doc.reports[0].observed.checked.pop(),
    (a) => a.doc.record.identity.request++,
    (a) => (a.doc.record.identity.platform = 'other'),
    (a) => (a.doc.record.identity.policy = 'invalid'),
    (a) => (a.run.head_sha = ref('unrelated')),
    (a) => (a.run.conclusion = 'cancelled'),
    (a) => (a.run.run_attempt = 2),
    (a) => (a.run.head_repository = { full_name: 'other/project' }),
    (a) => (a.run.updated_at = time(6)),
    (a) => delete a.run.updated_at,
    (_, b) => (b.run.run_started_at = undefined),
    (_, b) => (b.run.updated_at = time(9)),
    (_, b) => (b.run.run_attempt = 2),
    (_, b) => (b.run.conclusion = 'failure'),
    (_, b, c) => (c.run.run_started_at = b.run.run_started_at)
  ]) {
    const a = success(2, priorPolicy),
      b = success(3),
      c = success(4)

    damage(a, b, c)
    const actual = history([a, b, c])

    assert.equal(actual.history.barrier, true, String(damage))
    assert.equal(actual.proof({ operation, key: c.key }), null, String(damage))
    assert.equal(actual.documents.length, 0)
  }
})

test('ambiguous attempts and reruns cannot offer material even from an otherwise valid report', () => {
  const x = success(3)

  for (const actual of [
    history([x, x]),
    history([x], { ...target, attempt: 2 }),
    history([x], { ...target, fork: true })
  ]) {
    assert.equal(actual.proof({ operation, key: x.key }), null)
    assert.equal(actual.documents.length, 0)
  }
})

test('one timeline governs aggregates, member reads, syntax and material, including the cutoff itself', () => {
  for (const policy of [priorPolicy, current]) {
    const old = success(1, policy),
      next = success(2),
      recent = success(3)

    for (const rows of [
      [old, old, next, recent],
      [old, next, { ...recent, run: { ...recent.run, updated_at: time(5) } }],
      [old, { ...next, run: { ...next.run, updated_at: time(6) } }, recent],
      [old, { ...next, run: { ...next.run, updated_at: undefined } }, recent],
      [
        old,
        next,
        { ...recent, run: { ...recent.run, run_started_at: time(2) } }
      ]
    ]) {
      const actual = history(rows)

      assert.equal(actual.history.barrier, true)
      assert.equal(actual.documents.length, 0)
      assert.equal(actual.proof({ operation, key: recent.key }), null)
    }
  }
})

test('a receipt cannot change its producer between discovery and its last live check', async () => {
  const { confirmReceipt } = await import('../../ci/hosted/github.mjs')
  const { run } = success(1)

  for (const conclusion of ['success', 'failure', 'cancelled']) {
    const original = { ...run, conclusion }

    confirmReceipt(original, structuredClone(original))
    for (const patch of [
      { id: 2 },
      { run_attempt: 2 },
      { status: 'in_progress' },
      { head_sha: ref('other') },
      { path: 'another.yml' },
      { event: 'push' },
      { repository: { full_name: 'other/project' } },
      { head_repository: { full_name: 'fork/project' } },
      { conclusion: null },
      { pull_requests: [{ number: target.request + 1 }] },
      { updated_at: time(9) },
      { run_started_at: time(1) }
    ]) {
      assert.throws(() => confirmReceipt(original, { ...original, ...patch }))
    }
  }
})
