import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import yaml from 'js-yaml'
import { runVerification } from '../production-artifact-verification.mjs'
import { classifyChanges, readWorkspaceManifests } from '../ci-scope.mjs'
import parity from '../ci/validation-parity.cjs'

const workflow = (name) =>
  yaml.load(readFileSync('.github/workflows/' + name + '.yml', 'utf8'))

const integration = () => import('../ci/main-integration.mjs')

const manifests = readWorkspaceManifests(process.cwd())
const base = 'a'.repeat(40)
const tree = 'b'.repeat(40)
const identity = {
  base,
  repository: 'owner/project',
  run: '20',
  attempt: '1',
  head: 'c'.repeat(40),
  integration: 'd'.repeat(40)
}
const expected = { ...identity, tree, number: 14 }
const source = ['packages/core/src/index.ts', 'apps/asyra-design/src/index.ts']

function receipt() {
  const scope = {
    ...classifyChanges(source, manifests),
    identity,
    source: { base, tree }
  }
  const result = {
    version: 1,
    identity,
    selectionValid: true,
    status: 'passed',
    blockers: []
  }

  return {
    ...result,
    validation: parity.validationRecord(scope, result, {
      CI_PULL_REQUEST: '14'
    })
  }
}

test('main cannot enter change CI, scheduled CI or any PR forwarder', () => {
  const ci = workflow('main')

  assert.equal(ci.on.push, undefined)
  assert.equal(ci.jobs['post-merge-integration'], undefined)
  const main = workflow('main-integration')

  assert.deepEqual(main.on, { push: { branches: ['main'] } })
  assert.equal(main.concurrency['cancel-in-progress'], false)
  assert.deepEqual(Object.keys(main.jobs), ['scope', 'post-merge-integration'])
  const { scope, 'post-merge-integration': post } = main.jobs

  assert.deepEqual(
    scope.steps.filter((step) => step.run).map((step) => step.run),
    ['node scripts/ci/main-integration.mjs']
  )
  assert.deepEqual(
    scope.steps
      .filter((step) => step.uses)
      .map((step) => step.uses.split('@')[0]),
    ['actions/checkout', 'actions/setup-node']
  )
  assert.equal(post.uses, './.github/workflows/production-artifacts.yml')
  assert.equal(post.with.bim_artifact, 'smoke')
  assert.match(post.if, /post_merge_apps != '\[\]'/)
  assert.match(post.with.apps, /needs.scope.outputs.post_merge_apps/)
  const artifact = workflow('production-artifacts')

  assert.deepEqual(Object.keys(artifact.jobs), ['production-artifact-tests'])
  const steps = artifact.jobs['production-artifact-tests'].steps

  assert.deepEqual(
    steps.flatMap((s) => s.run ?? []),
    [
      'corepack enable && yarn set version 4.3.1',
      'yarn install --immutable',
      'node scripts/production-artifact-verification.mjs build',
      'node scripts/production-artifact-verification.mjs test'
    ]
  )
})

test('a post-merge build never repeats graph checks or Design typecheck', () => {
  const commands = []

  for (const mode of ['build', 'test']) {
    runVerification(
      mode,
      '["asyra-design"]',
      (command, args) => {
        commands.push([command, ...args])

        return { status: 0 }
      },
      { integration: true }
    )
  }

  assert.equal(commands.length, 2)
  assert.deepEqual(commands[0], [
    'yarn',
    'turbo',
    'run',
    '@asyra/asyra-design#react:build',
    '--concurrency=2'
  ])
  assert.ok(commands[1].includes('--test-name-pattern=^(Design) production '))
})

test('only the exact merged PR can declare pending production checks', async () => {
  const { verifiedArtifacts } = await integration()
  const proof = receipt()
  const selected = verifiedArtifacts(proof, expected)

  assert.deepEqual(selected.apps, [])
  assert.ok(selected.postMergeApps.length)
  assert.ok(selected.postMergeApps.includes('asyra-design'))
  for (const change of [
    { tree: base },
    { base: tree },
    { head: tree },
    { run: '21' },
    { number: 15 },
    { attempt: '2' },
    { repository: 'other/project' }
  ]) {
    assert.equal(verifiedArtifacts(proof, { ...expected, ...change }), null)
  }

  for (const mutate of [
    (r) => (r.version = 0),
    (r) => (r.blockers = ''),
    (r) => (r.validation.failures = ''),
    (r) => (r.selectionValid = false),
    (r) => (r.status = 'failed'),
    (r) => r.blockers.push('failed'),
    (r) => (r.validation.cadence = 'weekly'),
    (r) => (r.validation.outcome = 'failed'),
    (r) => r.validation.artifacts.postMergeApps.push('asyra-design'),
    (r) => r.validation.artifacts.postMergeApps.push('*'),
    (r) => (r.validation.selection.productionArtifacts = 'invalid')
  ]) {
    const other = structuredClone(proof)

    mutate(other)
    assert.equal(verifiedArtifacts(other, expected), null)
  }
})

test('burst merges coalesce pending consumers and cannot use PRs to retire smoke', async () => {
  const { pendingApps } = await integration()
  const early = { apps: [], postMergeApps: ['asyra-design', 'asyra-sim'] }
  const later = { apps: [], postMergeApps: ['asyra-sim'] }

  assert.deepEqual(
    new Set(pendingApps([early, later])),
    new Set(early.postMergeApps)
  )
  assert.throws(() =>
    pendingApps([{ apps: ['asyra-design'], postMergeApps: [] }])
  )
  assert.deepEqual(
    new Set(pendingApps([later, early])),
    new Set(early.postMergeApps)
  )
  assert.deepEqual(pendingApps([]), [])
  for (const bad of [
    { apps: [], postMergeApps: ['*'] },
    { apps: ['asyra-sim'], postMergeApps: ['asyra-sim'] },
    { apps: [] }
  ]) {
    assert.throws(() => pendingApps([bad]))
  }
})

test('unverified main changes can select only artifact consumers, never workspace or browser suites', async () => {
  const { artifactImpact } = await import('../ci-scope.mjs')

  for (const files of [
    source,
    ['.github/workflows/main.yml'],
    ['.github/workflows/main-integration.yml'],
    ['apps/asyra-bim/src/index.ts'],
    ['apps/asyra-bim/e2e/drag-preview.spec.ts']
  ]) {
    const { apps, postMergeApps } = classifyChanges(files, manifests)
      .executionPlan.checks.productionArtifacts

    const impact = artifactImpact(files, manifests)

    assert.deepEqual(apps, [])
    assert.deepEqual(
      new Set([...impact.apps, ...impact.postMergeApps]),
      new Set(postMergeApps)
    )
  }

  assert.deepEqual(
    artifactImpact(['.github/workflows/main-integration.yml'], manifests),
    { apps: [], postMergeApps: [] }
  )
})

test('the checkpoint spans replaced pushes and prior failures, including bootstrap and reruns', async () => {
  const { pendingCommits } = await integration()
  const order = [tree, identity.head, identity.integration, base]

  const git = (cmd) =>
    cmd === 'rev-list' ? order.join('\n') : identity.integration

  assert.deepEqual(pendingCommits(tree, [], git), [
    identity.integration,
    identity.head,
    tree
  ])
  assert.deepEqual(pendingCommits(tree, [base, identity.integration], git), [
    identity.head,
    tree
  ])
  assert.deepEqual(pendingCommits(tree, [tree], git), [])
  assert.deepEqual(pendingCommits(identity.head, [base, tree], git), [])
  assert.deepEqual(pendingCommits(identity.head, [base], git), [
    identity.integration,
    identity.head
  ])
  assert.throws(() => pendingCommits(tree, ['f'.repeat(40)], git))
  assert.throws(() =>
    pendingCommits(tree, [], (cmd) => (cmd === 'rev-list' ? tree : ''))
  )
})

test('only a validated receipt supplies pending work, unavailable evidence cannot open PR jobs', async () => {
  const { planCommit, pendingApps } = await integration()
  const { repository, head } = identity
  const commit = 'f'.repeat(40)
  const pull = {
    number: 14,
    head: { sha: head },
    merged_at: '2026-10-01',
    merge_commit_sha: commit,
    base: { ref: 'main', repo: { full_name: repository } }
  }
  const run = {
    id: 20,
    run_attempt: 1,
    repository: { full_name: repository },
    event: 'pull_request',
    conclusion: 'success',
    head_sha: head,
    pull_requests: [{ number: 14 }]
  }

  const lookup = (route) =>
    route.startsWith('commits/') ? [pull] : { workflow_runs: [run] }

  const input = { repository, commit, base, tree }
  const result = receipt()

  const select = () => ({
    apps: ['asyra-design'],
    postMergeApps: ['asyra-sim']
  })

  const valid = planCommit(
    input,
    lookup,
    () => result,
    () => assert.fail('reclassified verified PR')
  )

  assert.deepEqual(valid.apps, [])
  assert.deepEqual(
    valid.postMergeApps,
    result.validation.artifacts.postMergeApps
  )
  for (const read of [
    () => null,
    () => ({ ...result, status: 'failed' }),
    () => ({ ...result, validation: { ...result.validation, tree: base } })
  ]) {
    const fallback = planCommit(input, lookup, read, select)

    assert.deepEqual(fallback.apps, [])
    assert.deepEqual(fallback.postMergeApps, ['asyra-design', 'asyra-sim'])
    const directOnly = planCommit(input, lookup, read, () => ({
      apps: ['asyra-design'],
      postMergeApps: []
    }))

    assert.deepEqual(pendingApps([directOnly]), ['asyra-design'])
  }

  const direct = planCommit(
    input,
    () => [],
    () => assert.fail('no PR'),
    select
  )

  assert.deepEqual(direct.apps, [])
  assert.deepEqual(direct.postMergeApps, ['asyra-design', 'asyra-sim'])
  assert.throws(
    () =>
      planCommit(input, () => {
        throw new Error('API offline')
      }),
    /API offline/
  )
})
