import assert from 'node:assert/strict'
import test from 'node:test'
import { identity, ref } from './plan-examples.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import {
  pendingCommits,
  pendingApps,
  selectIntegrations,
  matchingSource,
  checkpoint
} from '../../ci/main-integration.mjs'

const [base, a, b, c, d] = ['base', 'a', 'b', 'c', 'd'].map(ref)
const lineage = [d, c, b, a, base]
const source = {
  ...identity(7),
  base,
  integration: ref('integration'),
  tree: ref('tree-b')
}
const pull = {
  merged_at: 'now',
  base: { repo: { full_name: source.repo }, ref: 'main' },
  head: { repo: { full_name: source.repo }, sha: source.head },
  merge_commit_sha: b,
  number: source.request
}
const run = {
  repository: { full_name: source.repo },
  head_repository: { full_name: source.repo },
  head_sha: source.head,
  event: 'pull_request',
  path: '.github/workflows/main.yml',
  pull_requests: [{ number: source.request }],
  id: 7,
  run_attempt: 1,
  status: 'completed',
  conclusion: 'success'
}
const id = 'build:apps/asyra-sim'
const key = digest(id)
const report = { id, key, status: 'passed' }
const plan = {
  identity: source,
  required: [id],
  prepare: [],
  operations: { [id]: { key } }
}
const doc = {
  version: 1,
  stamp: digest(plan),
  reports: [report],
  materials: [],
  selection: digest([[id, key]]),
  record: {
    identity: source,
    outcomes: [
      { id, key, status: 'passed', original: true, digest: digest(report) }
    ],
    conclusion: 'success'
  }
}
const claim = {
  commit: b,
  tree: source.tree,
  repo: source.repo,
  policy: source.policy,
  platform: source.platform,
  producer: source.producer
}

const verified = () => matchingSource(claim, pull, [run], () => ({ doc, plan }))

test('only completed first-parent checkpoints can cover replaced pushes and older reruns', () => {
  assert.deepEqual(
    pendingCommits(c, [base], () => lineage.join('\n')),
    [a, b, c]
  )
  assert.deepEqual(
    pendingCommits(b, [d], () => lineage.join('\n')),
    []
  )
  assert.throws(() => pendingCommits(d, [], () => lineage.join('\n')))
  assert.throws(() =>
    pendingCommits(d, [ref('missing')], () => lineage.join('\n'))
  )
  assert.throws(() =>
    pendingCommits(ref('outside'), [base], () => lineage.join('\n'))
  )
  const success = {
    ...run,
    event: 'push',
    head_branch: 'main',
    path: '.github/workflows/main-integration.yml'
  }
  const jobs = [
    'scope',
    'post-merge-integration / production-artifact-tests',
    'checkpoint'
  ].map((name) => ({ name, run_id: 7, run_attempt: 1, conclusion: 'success' }))

  assert.equal(checkpoint(success, jobs, source.repo), true)
  for (const delta of [
    { run_attempt: 2 },
    { conclusion: 'failure' },
    { event: 'pull_request' },
    { head_branch: 'other' }
  ]) {
    assert.equal(checkpoint({ ...success, ...delta }, jobs, source.repo), false)
  }

  assert.equal(checkpoint(success, jobs.slice(0, 1), source.repo), false)
  assert.equal(
    checkpoint(
      success,
      jobs.map((job) =>
        job.name.startsWith('post-') ? { ...job, conclusion: 'failure' } : job
      ),
      source.repo
    ),
    false
  )
})

test('only a current, successful, complete source plan on the exact merged tree can supply consumer identities', () => {
  assert.deepEqual(verified(), { base, apps: ['asyra-sim'] })

  const read = () => ({ doc, plan })

  for (const change of [
    { tree: ref('wrong') },
    { commit: c },
    { policy: 'other' },
    { repo: 'other/project' }
  ]) {
    assert.equal(
      matchingSource({ ...claim, ...change }, pull, [run], read),
      null
    )
  }

  for (const delta of [
    { status: 'queued' },
    { conclusion: 'failure' },
    { conclusion: 'cancelled' },
    { run_attempt: 2 },
    { repository: { full_name: 'other/project' } }
  ]) {
    assert.equal(
      matchingSource(claim, pull, [run, { ...run, ...delta, id: 8 }], read),
      null
    )
  }

  for (const bad of [
    null,
    { doc: { ...doc, version: 0 }, plan },
    { doc, plan: { ...plan, required: [] } },
    { doc: { ...doc, record: { ...doc.record, outcomes: [] } }, plan }
  ]) {
    assert.equal(
      matchingSource(claim, pull, [run], () => bad),
      null
    )
  }
})

test('merge, squash and multi-commit rebase consume each verified span once and isolate intervening unverified changes', async () => {
  const recovered = []

  const recover = (from, to) => {
    recovered.push([from, to])

    return ['asyra-design']
  }

  for (const span of [[b], [a, b]]) {
    const items = await selectIntegrations(
      base,
      span,
      () => verified(),
      recover
    )

    assert.deepEqual(pendingApps(items), ['asyra-sim'])
    assert.equal(items.length, 1)
  }

  assert.deepEqual(recovered, [])
  const changes = await selectIntegrations(
    base,
    [a, b, c, d],
    (commit) => {
      if (commit === b) {
        return verified()
      }

      return commit === d ? { base: c, apps: ['asyra-sim'] } : null
    },
    recover
  )

  assert.deepEqual(recovered, [[b, c]])
  assert.deepEqual(pendingApps(changes), ['asyra-sim', 'asyra-design'])
  assert.throws(() => pendingApps([{ apps: ['unknown'] }]))
  await assert.rejects(() =>
    selectIntegrations(
      base,
      [a],
      () => null,
      () => {
        throw new Error('missing graph')
      }
    )
  )
})
