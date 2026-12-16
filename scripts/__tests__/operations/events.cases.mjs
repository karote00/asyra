import test from 'node:test'
import assert from 'node:assert/strict'
import {
  prEvent,
  localEvent,
  currentRequest,
  scheduledEvent
} from '../../ci/planning/events.mjs'
import { identity, ref } from './plan-examples.mjs'
const {
  repo,
  request,
  head,
  base,
  run,
  attempt,
  policy,
  platform,
  producer,
  tree
} = identity()
const integration = ref('candidate')
const info = { repo, run, attempt, policy, platform, producer, integration }
const pull = {
  number: request,
  state: 'open',
  head: { sha: head, repo: { full_name: repo } },
  base: { sha: base, ref: 'main', repo: { full_name: repo } },
  draft: false,
  merge_commit_sha: integration
}

function pr(body = {}, action = 'synchronize', parents = [base, head]) {
  return prEvent(
    info,
    { action, number: request, pull_request: { ...pull, ...body } },
    (sha) => {
      assert.equal(sha, integration)

      return { tree, parents }
    }
  )
}

test('PR admission binds the integrated commit and both parents and checks the live request', () => {
  for (const action of [
    'opened',
    'reopened',
    'synchronize',
    'ready_for_review'
  ]) {
    const id = pr({}, action)

    assert.deepEqual(id, { ...identity(), integration })
    assert.equal(currentRequest(id, pull), true)
    for (const patch of [
      { state: 'closed' },
      { draft: true },
      { head: { ...pull.head, sha: ref('updated') } },
      { base: { ...pull.base, sha: ref('new target') } },
      { merge_commit_sha: ref('superseded') }
    ]) {
      assert.equal(currentRequest(id, { ...pull, ...patch }), false)
    }
  }

  assert.equal(
    pr({ head: { ...pull.head, repo: { full_name: 'fork/project' } } }).fork,
    true
  )
  for (const invalid of [
    () => pr({ draft: true }),
    () => pr({ state: 'closed' }),
    () => pr({ number: 44 }),
    () => pr({ base: { ...pull.base, ref: 'release' } }),
    () => pr({}, 'labeled'),
    () => pr({}, 'opened', [head, base]),
    () => pr({}, 'opened', [base, head, tree])
  ]) {
    assert.throws(invalid)
  }
})
test('local and scheduled adapters cannot impersonate hosted PR results and schedule periods use Taipei time', () => {
  const local = localEvent({ ...info, base, head }, () => ({ tree }))

  assert.equal(local.domain, 'local')
  assert.equal(local.event, 'local')
  assert.equal(local.request, undefined)

  const scheduled = (date, action = 'weekly') =>
    scheduledEvent(info, action, date, () => ({ tree }))

  assert.equal(scheduled('2026-12-19T16:00:00Z').period, '2026-12-20')
  assert.equal(scheduled('2026-12-19T15:59:00Z', 'daily').period, '2026-12-19')
  assert.equal(scheduled('2026-12-19T21:00:00Z', 'daily').period, '2026-12-20')
  assert.throws(() => scheduled('invalid'))
  assert.throws(() => scheduled('2026-12-19T16:00:00Z', 'pr'))
})
