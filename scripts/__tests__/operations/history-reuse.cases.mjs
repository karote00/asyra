import test from 'node:test'
import assert from 'node:assert/strict'
import { identity } from './plan-examples.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { proofLookup } from '../../ci/planning/history.mjs'
const row = { operation: { id: 'check' }, key: digest('subject') }
const item = {
  id: 'check',
  key: row.key,
  status: 'passed',
  original: true,
  digest: digest('evidence')
}
const origin = { identity: identity(), conclusion: 'success', outcomes: [item] }
const later = { identity: identity(2), conclusion: 'success', outcomes: [item] }

function lookup(records, extra = {}) {
  return proofLookup(identity(4), {
    records,
    complete: true,

    authenticate: () => true,

    ...extra
  })(row)
}

test('a missing attempt, contradictory outcome or incomplete receipt cannot inherit an older green run', () => {
  for (const newer of [
    { ...later, conclusion: 'cancelled', outcomes: [] },
    {
      ...later,
      outcomes: [{ ...item, status: 'failed', key: digest('second') }, item]
    },
    { ...later, outcomes: [null] },
    { ...later, outcomes: [{ ...item, status: 'passed', original: false }] },
    { ...later, outcomes: [{ ...item, id: 'other' }] }
  ]) {
    assert.equal(lookup([origin, newer]), null)
  }

  assert.equal(lookup(undefined), null)
  assert.equal(lookup([origin], { complete: 'true' }), null)
})
test('a reused result points back to its verified original without reviving it after a later failure', () => {
  const pointer = lookup([origin])
  const reused = {
    ...later,
    outcomes: [{ ...item, original: false, proof: pointer }]
  }

  assert.deepEqual(lookup([origin, reused]), pointer)
  assert.deepEqual(lookup([reused, origin]), pointer)
  assert.equal(lookup([reused]), null)
  const altered = structuredClone(reused)

  altered.outcomes[0].proof.head = identity(3).head
  assert.equal(lookup([origin, altered]), null)
  const invalid = {
    ...later,
    conclusion: 'failure',
    outcomes: [{ ...item, status: 'failed' }]
  }

  assert.equal(
    lookup([origin, invalid, { ...reused, identity: identity(3) }]),
    null
  )
})
test('a late rerun revoking an older result outranks an earlier completion with a higher workflow number', () => {
  const rerun = {
    ...origin,
    identity: { ...identity(), attempt: 2 },
    order: 33,
    conclusion: 'failure',
    outcomes: [{ ...item, status: 'failed' }]
  }
  const prior = { ...later, order: 24 }

  for (const records of [
    [prior, rerun],
    [rerun, prior]
  ]) {
    assert.equal(lookup(records), null)
  }
})
