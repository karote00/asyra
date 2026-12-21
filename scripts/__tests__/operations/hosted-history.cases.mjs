import assert from 'node:assert/strict'
import test from 'node:test'
import { identity, ref } from './plan-examples.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { proofLookup } from '../../ci/planning/history.mjs'
import {
  collectPrior,
  makeReceipt,
  verifyReceipt
} from '../../ci/hosted/receipts.mjs'

const current = (n) => ({ ...identity(n), integration: ref('merge' + n) })

const target = current(4)
const name = 'test:unit'
const key = digest('first')
const runner = {
  id: name,
  key,
  status: 'passed',
  observed: { files: ['unit'] }
}
const outcome = {
  id: name,
  key,
  status: 'passed',
  original: true,
  digest: digest(runner)
}
const item = { operation: { id: name }, key }
const source = current(1)

const header = (id) => ({
  id: id.run,
  run_started_at: new Date(Date.UTC(2026, 0, 1, 0, id.run)).toISOString(),
  updated_at: new Date(Date.UTC(2026, 0, 1, 0, id.run, 30)).toISOString(),
  run_attempt: id.attempt,
  head_sha: id.head,
  status: 'completed',
  conclusion: 'success',
  event: 'pull_request',
  path: '.github/workflows/main.yml',
  repository: { full_name: id.repo },
  head_repository: { full_name: id.repo },
  pull_requests: [{ number: id.request }]
})

const plan = {
  identity: source,
  required: [name],
  execute: [name],
  prepare: [],
  reused: [],
  operations: { [name]: { key } },
  groups: [{ id: 'g0', operations: [name] }]
}
const result = { identity: source, conclusion: 'success', outcomes: [outcome] }

const first = () =>
  makeReceipt(
    plan,
    result,
    [
      {
        id: 'g0',
        identity: source,
        plan: digest(plan),
        status: 'success',
        reports: [runner],
        effects: []
      }
    ],
    []
  )

const lookup = (prior) => proofLookup(target, prior.history)(item)

const from = (data, id = target) =>
  collectPrior(
    id,
    data.map((v) => v[0]),
    (r) => data.find(([header]) => header === r)[1]
  )

test('authenticated PR history reopens the producer report and refuses ambiguous or substituted evidence', () => {
  const run = header(source)
  const valid = first()

  verifyReceipt(run, valid, target)
  const prior = from([[run, valid]])
  const proof = lookup(prior)

  assert.equal(proof.run, 1)
  const report = prior.originals.load(proof, name, key)

  assert.equal(prior.originals.authenticate(proof, report, name, key), true)
  assert.equal(
    prior.originals.authenticate(proof, { ...report, observed: {} }, name, key),
    false
  )
  assert.throws(() => prior.originals.load({ ...proof, attempt: 2 }, name, key))
  for (const delta of [
    { status: 'in_progress' },
    { conclusion: 'failure' },
    { run_attempt: 2 },
    { id: 100 },
    { head_sha: ref('other') },
    { event: 'push' },
    { path: 'other' },
    { head_repository: { full_name: 'other/repo' } },
    { pull_requests: [{ number: 20 }] }
  ]) {
    assert.throws(() => verifyReceipt({ ...run, ...delta }, valid, target))
  }

  for (const change of [
    (doc) => {
      doc.reports[0].observed.files = []
    },
    (doc) => {
      doc.reports = []
    },
    (doc) => {
      doc.record.outcomes.push(outcome)
    },
    (doc) => {
      doc.record.identity.request++
    },
    (doc) => {
      doc.record.identity.fork = true
    },
    (doc) => {
      doc.record.identity.policy = 'other'
    },
    (doc) => {
      doc.record.conclusion = 'failure'
    },
    (doc) => {
      doc.record.outcomes = []
    },
    (doc) => {
      doc.version = 0
    }
  ]) {
    const next = structuredClone(valid)

    change(next)
    assert.throws(() => verifyReceipt(run, next, target))
    assert.equal(lookup(from([[run, next]])), null)
  }

  assert.equal(lookup(from([[run, valid]], { ...target, fork: true })), null)
})

test('later failure, cancellation, missing history or superseded attempts cannot resurrect an earlier success', () => {
  const run = header(source)
  const earlier = [run, first()]
  const next = header(current(2))

  for (const conclusion of ['failure', 'cancelled', 'skipped', 'success']) {
    assert.equal(lookup(from([[{ ...next, conclusion }, null], earlier])), null)
  }

  assert.equal(
    lookup(from([earlier, [{ ...next, conclusion: 'failure' }, null]])),
    null
  )
  assert.equal(
    lookup(from([[{ ...run, run_attempt: 2 }, first()], earlier])),
    null
  )
  assert.equal(
    lookup(
      from([[{ ...next, pull_requests: [{ number: 45 }] }, null], earlier])
    ).run,
    1
  )
  const excluded = from([[header(target), first()], earlier])

  assert.equal(lookup(excluded).run, 1)
  const newer = from([[header(current(5)), null], earlier])

  assert.equal(lookup(newer), null)
})

test('reused results preserve their original run and require the earlier report to be present', () => {
  const earlier = [header(source), first()]
  const proof = lookup(from([earlier]))
  const id = current(2)
  const reused = makeReceipt(
    { ...plan, identity: id, execute: [], groups: [], reused: [name] },
    {
      identity: id,
      conclusion: 'success',
      outcomes: [{ ...outcome, original: false, proof }]
    },
    [],
    []
  )
  const second = [header(id), reused]

  assert.equal(lookup(from([second])), null)
  const replay = from([second, earlier])

  assert.deepEqual(lookup(replay), proof)
  assert.deepEqual(replay.originals.load(proof, name, key), runner)
})

import { verifyActiveAttempt } from '../../ci/hosted/github.mjs'

test('queued matrix runs require a unique active job on this exact attempt and cannot certify prior success', () => {
  const queued = { ...header(target), status: 'queued', conclusion: null }
  const worker = { GITHUB_JOB: 'worker', GROUP_ID: 'g2' }
  const active = {
    name: 'worker (g2)',
    run_id: target.run,
    run_attempt: target.attempt,
    head_sha: target.head,
    status: 'in_progress',
    conclusion: null
  }
  let lists = 0

  const verify = (run = queued, rows = [active], env = worker) =>
    verifyActiveAttempt(target, run, env, () => {
      lists++

      return rows
    })

  verify()
  assert.equal(lists, 1)
  verify({ ...queued, status: 'in_progress' })
  assert.equal(lists, 1)
  for (const job of ['plan', 'validate']) {
    verify(queued, [{ ...active, name: job }], { GITHUB_JOB: job })
  }

  for (const patch of [
    { id: 1 },
    { head_sha: ref('moving') },
    { run_attempt: 2 },
    { status: 'completed' },
    { conclusion: 'success' },
    { conclusion: 'cancelled' },
    { status: 'waiting' },
    { event: 'push' },
    { path: 'other.yml' }
  ]) {
    assert.throws(() => verify({ ...queued, ...patch }))
  }

  for (const patch of [
    { name: 'worker (g1)' },
    { run_id: 1 },
    { run_attempt: 2 },
    { head_sha: ref('moving') },
    { status: 'queued' },
    { status: 'completed' },
    { conclusion: 'cancelled' }
  ]) {
    assert.throws(() => verify(queued, [{ ...active, ...patch }]))
  }

  assert.throws(() => verify(queued, []))
  assert.throws(() => verify(queued, [active, active]))
  assert.throws(() => verify(queued, [active], { GITHUB_JOB: 'worker' }))
  assert.throws(() => verify(queued, [active], { GITHUB_JOB: 'validate' }))
})

test('an older missing artifact cannot invalidate fresh work or revive a missing original', async () => {
  const { verifiedArtifact } = await import('../../ci/hosted/github.mjs')
  const newest = current(3)
  const recent = { ...header(newest), run_started_at: '2026-01-01T00:01:00Z' }
  const original = {
    ...header(source),
    run_started_at: '2025-12-31T23:59:59Z',
    updated_at: '2026-01-01T00:00:00Z'
  }
  const fresh = first()

  fresh.record = { ...fresh.record, identity: newest }

  const recover = (
    old = original,
    latest = recent,
    read = () => verifiedArtifact(old, [], 'missing')
  ) =>
    collectPrior(target, [old, latest], (run) =>
      run === latest ? fresh : read()
    )

  const result = recover()

  assert.equal(result.history.barrier, false)
  assert.equal(lookup(result).run, 3)
  assert.deepEqual(
    result.documents.map(({ run }) => run.id),
    [3]
  )
  assert.throws(() =>
    result.originals.load({ ...lookup(result), run: 1 }, name, key)
  )
  for (const change of [
    { run_attempt: 2 },
    { updated_at: recent.run_started_at },
    { updated_at: undefined },
    { status: 'queued' },
    { conclusion: 'cancelled' },
    { head_repository: { full_name: 'external/project' } }
  ]) {
    assert.equal(recover({ ...original, ...change }).history.barrier, true)
  }

  assert.equal(
    recover(original, recent, () => {
      throw new Error('unverified')
    }).history.barrier,
    true
  )
  assert.equal(
    recover(original, { ...recent, run_started_at: undefined }).history.barrier,
    true
  )
  assert.equal(
    collectPrior(target, [original], () =>
      verifiedArtifact(original, [], 'missing')
    ).history.barrier,
    true
  )
})

test('a recovered suffix keeps only newer original observations across multiple pushes', async () => {
  const { fileOrigins } = await import('../../ci/planning/file-results.mjs')
  const { verifiedArtifact } = await import('../../ci/hosted/github.mjs')
  const missing = header(source)
  const a = digest('a')
  const b = digest('b')
  const absent = digest('unavailable source')
  const runs = [missing]
  const documents = new Map()

  for (const number of [2, 3]) {
    const candidate = current(number)

    runs.push({
      ...header(candidate),
      run_started_at: '2026-01-01T00:0' + number + ':00Z',
      updated_at: '2026-01-01T00:0' + number + ':30Z'
    })
    const value = first()
    const report = {
      ...runner,
      key: digest(number),
      observed: { checked: [number === 2 ? a : b] }
    }

    value.reports = [report]
    value.record = {
      ...value.record,
      identity: candidate,
      outcomes: [{ ...outcome, key: report.key, digest: digest(report) }]
    }
    value.selection = digest([[name, report.key]])
    documents.set(number, value)
  }

  const { history } = collectPrior(
    target,
    runs,
    (r) => documents.get(r.id) ?? verifiedArtifact(r, [], 'absent')
  )
  const hits = fileOrigins(
    target,
    history,
    proofLookup(target, history),
    item.operation,
    [a, b, absent],
    digest(4)
  )

  assert.deepEqual(
    hits.map((o) => [o.source.run, o.files]),
    [
      [3, [b]],
      [2, [a]]
    ]
  )

  const afterExpiry = (rows) =>
    collectPrior(target, rows, (r) =>
      r.id === 3 ? documents.get(3) : verifiedArtifact(r, [], 'absent')
    )

  const expired = afterExpiry(
    runs.map((r) => (r.id === 2 ? { ...r, updated_at: undefined } : r))
  )

  assert.equal(expired.history.barrier, true)
  assert.equal(expired.documents.length, 0)
  const known = afterExpiry(runs)

  assert.equal(known.history.barrier, false)
  assert.deepEqual(
    known.documents.map((d) => d.run.id),
    [3]
  )
  assert.deepEqual(
    fileOrigins(
      target,
      known.history,
      proofLookup(target, known.history),
      item.operation,
      [a, b],
      digest(4)
    ).flatMap((h) => h.files),
    [b]
  )
})
