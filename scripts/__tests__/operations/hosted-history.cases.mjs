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
