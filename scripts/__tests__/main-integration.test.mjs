import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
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
    status: 'completed',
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

test('a strict branch update reuses only an identical completed PR selection with disjoint target inputs', async () => {
  const { latestSuccess } = await import('../ci/validation-history.cjs')
  const { admitSynchronization, independentChanges } =
    await import('../ci/target-sync.mjs')
  const previous = receipt()
  const prior = { ...expected }
  const current = {
    ...structuredClone(previous.validation),
    run: '30',
    tree: 'e'.repeat(40),
    base: 'f'.repeat(40)
  }
  const event = {
    number: 14,
    before: identity.head,
    after: '1'.repeat(40),
    action: 'synchronize',
    pull_request: {
      base: { ref: 'main', sha: current.base },
      head: { sha: '1'.repeat(40), repo: { full_name: identity.repository } }
    }
  }
  const run = {
    id: 20,
    run_attempt: 1,
    event: 'pull_request',
    status: 'completed',
    conclusion: 'success',
    head_sha: identity.head,
    repository: { full_name: identity.repository },
    pull_requests: [{ number: 14 }]
  }
  const args = {
    previous,
    prior,
    current,
    event,
    parents: [event.before, current.base],
    repository: identity.repository
  }

  assert.equal(admitSynchronization(args), true)
  for (const mutate of [
    (a) => (a.previous.status = 'failed'),
    (a) => a.previous.blockers.push('failed'),
    (a) => (a.previous.selectionValid = false),
    (a) => (a.previous.identity.attempt = '2'),
    (a) => (a.previous.identity.head = tree),
    (a) => (a.previous.validation.pullRequest = 15),
    (a) => (a.prior.tree = base),
    (a) => (a.current.environment.node = 'old'),
    (a) => (a.current.selection.paths = 'aliased'),
    (a) => (a.event.action = 'opened'),
    (a) => (a.event.pull_request.head.repo.full_name = 'another/repo'),
    (a) => a.parents.reverse(),
    (a) => a.parents.push(tree)
  ]) {
    const bad = structuredClone(args)

    mutate(bad)
    assert.equal(admitSynchronization(bad), false)
  }

  assert.equal(latestSuccess([run], event, identity.repository).id, 20)
  const newer = { ...run, id: 21, updated_at: '2026-10-01T00:00:00Z' }
  const retry = {
    ...run,
    run_attempt: 2,
    updated_at: '2026-10-02T00:00:00Z',
    conclusion: 'failure'
  }

  assert.equal(
    latestSuccess([newer, retry], event, identity.repository),
    undefined
  )
  assert.equal(
    latestSuccess(
      [run, { ...run, id: 22, pull_requests: [{ number: 15 }] }],
      event,
      identity.repository
    )?.id,
    20
  )
  assert.equal(
    latestSuccess([{ ...run, pull_requests: [] }], event, identity.repository),
    undefined
  )
  for (const conclusion of ['failure', 'cancelled', null]) {
    assert.equal(
      latestSuccess(
        [run, { ...run, id: 21, conclusion }],
        event,
        identity.repository
      ),
      undefined
    )
  }

  const impact = (paths) => classifyChanges(paths, manifests)

  const design = impact(['apps/asyra-design/src/index.ts'])

  assert.equal(
    independentChanges(
      impact(['scripts/ci-scope.mjs']),
      impact(['apps/asyra-bim/src/index.ts'])
    ),
    false
  )
  assert.equal(
    independentChanges(
      impact([
        'docs/ai/workflows/multi-agent-templates/agents/product_architect.toml'
      ]),
      design
    ),
    false
  )

  assert.equal(
    independentChanges(design, impact(['apps/asyra-bim/src/index.ts'])),
    true
  )
  assert.equal(
    independentChanges(design, impact(['docs/ai/framework/plans/parallel.md'])),
    true
  )
  for (const file of [
    'apps/asyra-design/src/feature.ts',
    'packages/core/src/index.ts',
    'scripts/ci-scope.mjs',
    'yarn.lock',
    '.github/workflows/main.yml'
  ]) {
    assert.equal(independentChanges(design, impact([file])), false, file)
  }
})
test('web merge safeguards retain a required aggregate even when the branch update qualifies', () => {
  const jobs = workflow('main').jobs

  assert.equal(jobs.scope.permissions.actions, 'read')
  assert.equal(jobs.scope.permissions.contents, 'read')
  assert.match(jobs.scope.outputs.sync_proof, /steps\.sync/)
  for (const job of [
    'workspace-validation',
    'dependency-validation',
    'source-checks'
  ]) {
    assert.match(jobs[job].if, /sync_proof/)
  }

  assert.doesNotMatch(jobs.validate.if, /sync_proof/)
  const step = jobs.validate.steps.find((s) =>
    s.run?.includes('target-sync.mjs verify')
  )

  assert.ok(step?.env.CI_SYNC_PROOF)
  assert.ok(
    jobs.validate.steps.some(
      (s) =>
        s.run?.includes('workflow-results.cjs aggregate') &&
        s.if?.includes('sync_proof')
    )
  )
})

test('synchronized validation is bound to this checkout, job outcomes, attempt and PR', async () => {
  const { verifyProof } = await import('../ci/target-sync.mjs')

  const git = (ref) =>
    execFileSync('git', ['rev-parse', ref], { encoding: 'utf8' }).trim()

  const integration = git('HEAD')
  const event = {
    action: 'synchronize',
    before: identity.head,
    after: '1'.repeat(40),
    number: 14,
    pull_request: {
      draft: false,
      base: { ref: 'main', sha: '2'.repeat(40) },
      head: { sha: '1'.repeat(40), repo: { full_name: identity.repository } }
    }
  }
  const env = {
    GITHUB_EVENT_NAME: 'pull_request',
    GITHUB_REPOSITORY: identity.repository,
    GITHUB_RUN_ID: '21',
    GITHUB_RUN_ATTEMPT: '1',
    GITHUB_SHA: integration,
    CI_PULL_REQUEST: '14',
    ImageVersion: '20261215'
  }
  const selection = classifyChanges(
    ['apps/asyra-design/src/index.ts'],
    manifests
  )
  const previous = receipt()

  previous.validation = parity.validationRecord(
    { ...selection, identity, source: { base, tree } },
    previous,
    env
  )
  const scope = {
    version: 2,
    ...selection,
    identity: {
      ...identity,
      head: event.after,
      base: event.pull_request.base.sha,
      run: '21',
      integration
    },
    synchronization: {
      previous,
      prior: expected,
      parents: [identity.head, event.pull_request.base.sha],
      delta: ['apps/asyra-bim/src/index.ts'],
      tree: git('HEAD^{tree}')
    }
  }
  const jobs = workflow('main').jobs
  const step = jobs.validate.steps.find((s) => s.env?.CI_SYNC_JOBS)
  const required = [
    'scope',
    'e2e-tests',
    'collaboration-e2e-tests',
    'production-artifact-tests'
  ]
  const outcomes = Array.from(
    step.env.CI_SYNC_JOBS.matchAll(/needs\.([\w-]+)\.result/g),
    (m) => m[1]
  )

  assert.deepEqual([...outcomes].sort(), [...jobs.validate.needs].sort())
  env.CI_SYNC_JOBS = outcomes
    .map((j) => (required.includes(j) ? 'success' : 'skipped'))
    .join(' ')
  env.CI_SYNC_PROOF = parity.digestSelection(scope)
  const result = verifyProof(scope, event, env)

  assert.equal(result.status, 'passed')
  assert.equal(result.reusedFrom.run, '20')
  assert.equal(result.validation.tree, git('HEAD^{tree}'))
  for (const key of [
    'CI_SYNC_PROOF',
    'GITHUB_SHA',
    'GITHUB_RUN_ATTEMPT',
    'ImageVersion',
    'GITHUB_REPOSITORY'
  ]) {
    assert.throws(() =>
      verifyProof(scope, event, { ...env, [key]: 'different' })
    )
  }

  for (const [index] of outcomes.entries()) {
    const states = env.CI_SYNC_JOBS.split(' ')

    states[index] = 'failure'
    assert.throws(() =>
      verifyProof(scope, event, { ...env, CI_SYNC_JOBS: states.join(' ') })
    )
  }

  event.pull_request.draft = true
  assert.throws(() => verifyProof(scope, event, env))
})

test('unchanged PR evidence preserves post-merge work only for an authenticated inert delta', async () => {
  const { metadataProof } = await import('../ci/metadata-proof.mjs')
  const { verifyProof } = await import('../ci/target-sync.mjs')

  const git = (ref) =>
    execFileSync('git', ['rev-parse', ref], { encoding: 'utf8' }).trim()

  const previous = receipt()
  const head = '4'.repeat(40)
  const event = {
    action: 'synchronize',
    number: 14,
    before: identity.head,
    after: head,
    pull_request: {
      draft: false,
      base: { ref: 'main', sha: identity.base },
      head: { sha: head, repo: { full_name: identity.repository } }
    }
  }
  const integration = git('HEAD')
  const env = {
    GITHUB_REPOSITORY: identity.repository,
    GITHUB_EVENT_NAME: 'pull_request',
    GITHUB_SHA: integration,
    GITHUB_RUN_ID: '21',
    GITHUB_RUN_ATTEMPT: '1',
    CI_PULL_REQUEST: '14',
    ImageVersion: '24',
    ImageOS: 'linux',
    CI_SYNC_JOBS:
      'success skipped skipped skipped success success success skipped skipped skipped skipped skipped skipped skipped skipped skipped'
  }
  const id = { ...identity, head, run: '21', integration }
  const { runtime } = await import('../ci/check-reuse.cjs')

  previous.validation.environment.image = env.ImageVersion
  const { checkResultsFor } = await import('./workflow-fixtures.cjs')

  previous.jobs = {
    workspaces: { environment: runtime(env) },
    selectedCheckResults: checkResultsFor({
      ...classifyChanges(source, manifests),
      identity
    })
  }
  const graph = {
    identity,
    environment: runtime(env),
    relationshipMapDigest:
      previous.jobs.selectedCheckResults.relationshipMapDigest,
    files: []
  }

  previous.jobs.testReview = graph
  previous.producerResults = { sourceChecks: 'success', validate: 'success' }
  const input = {
    previous,
    prior: expected,
    identity: id,
    event,
    changes: ['.gitignore'],
    tree: git('HEAD^{tree}'),
    env
  }
  const proof = metadataProof(input)

  assert.ok(proof)
  const scope = {
    version: 2,
    ...classifyChanges([], manifests),
    identity: id,
    synchronization: proof
  }

  const verify = (s) =>
    verifyProof(s, event, { ...env, CI_SYNC_PROOF: parity.digestSelection(s) })

  const result = verify(scope)

  assert.deepEqual(result.validation.selection, previous.validation.selection)
  assert.deepEqual(result.validation.artifacts, previous.validation.artifacts)
  assert.equal(result.validation.run, id.run)
  assert.equal(result.validation.tree, input.tree)
  const { admitCheckHistory } = await import('../ci/target-sync.mjs')
  const after = '7'.repeat(40)
  const following = {
    identity: { ...id, head: after, run: '22' },
    previous: result,
    repository: identity.repository,
    event: {
      ...event,
      before: head,
      after,
      pull_request: {
        ...event.pull_request,
        head: { ...event.pull_request.head, sha: after }
      }
    },
    prior: { ...id, tree: input.tree, number: event.number },
    changes: ['apps/asyra-bim/src/index.ts']
  }
  const history = admitCheckHistory(following)

  assert.deepEqual(history?.identity, identity)
  assert.deepEqual(history.changes, following.changes)
  assert.deepEqual(history.testReview, graph)
  const changed = structuredClone(following)

  changed.previous.retained.previous.jobs.testReview.relationshipMapDigest =
    'wrong'
  assert.equal(admitCheckHistory(changed)?.testReview, undefined)
  assert.equal(
    admitCheckHistory({
      ...following,
      previous: { ...result, status: 'failed' }
    }),
    undefined
  )
  for (const patch of [
    { changes: ['.gitignore', 'apps/asyra-design/src/index.tsx'] },
    { changes: ['.yarnrc.yml'] },
    { changes: [] },
    { prior: { ...expected, base: head } },
    { identity: { ...id, head: identity.head } },
    { previous: { ...previous, status: 'failed' } },
    { env: { ...env, ImageVersion: 'other' } }
  ]) {
    assert.equal(metadataProof({ ...input, ...patch }), undefined)
  }

  assert.throws(() =>
    verify({
      ...scope,
      synchronization: { ...proof, delta: ['packages/core/src/index.ts'] }
    })
  )
  assert.throws(() =>
    verify({
      ...scope,
      ...classifyChanges(['apps/asyra-design/src/index.tsx'], manifests)
    })
  )
})

test('source history rejects foreign, stale, failed and incomplete predecessor evidence', async () => {
  const { admitCheckHistory } = await import('../ci/target-sync.mjs')
  const { checkResultsFor } = await import('./workflow-fixtures.cjs')
  const scope = { ...classifyChanges(source, manifests), identity }
  const previous = {
    ...receipt(),
    producerResults: { validate: 'success', sourceChecks: 'success' },
    jobs: { selectedCheckResults: checkResultsFor(scope) }
  }
  const current = { ...identity, run: '21', head: 'e'.repeat(40) }
  const event = {
    action: 'synchronize',
    number: 14,
    before: identity.head,
    after: current.head,
    pull_request: {
      base: { ref: 'main', sha: base },
      head: { sha: current.head, repo: { full_name: identity.repository } }
    }
  }
  const input = {
    previous,
    identity: current,
    event,
    repository: identity.repository,
    prior: expected,
    changes: source
  }

  assert.deepEqual(admitCheckHistory(input).identity, identity)
  const { workspaceProof } = await import('../ci/workspace-reuse.cjs')
  const records = scope.workspaceMatrix.map((w) => ({
    workspace: w.name,
    status: 'success',
    environment: 'runner'
  }))
  const proof = workspaceProof(scope, records, null, 'runner')

  assert.ok(records.length > 1)

  function history(state, patch = {}) {
    return admitCheckHistory({
      ...input,
      previous: {
        ...previous,
        producerResults: {
          ...previous.producerResults,
          workspaceValidation: state
        },
        jobs: { ...previous.jobs, workspaces: { ...proof, ...patch } }
      }
    })?.workspaces
  }

  assert.deepEqual(history('success'), proof)
  assert.equal(history('failure'), undefined)
  assert.equal(history('skipped'), undefined)
  assert.equal(
    history('success', { results: proof.results.slice(1) }),
    undefined
  )
  assert.equal(
    history('success', { results: [...proof.results, proof.results[0]] }),
    undefined
  )
  const inherited = {
    reused: records.map((r) => r.workspace),
    results: proof.results.map((r) => ({ ...r, origin: '19' }))
  }

  assert.ok(history('skipped', inherited))
  assert.equal(history('success', inherited), undefined)
  for (const mutate of [
    (x) => (x.event.action = 'reopened'),
    (x) => (x.event.before = current.head),
    (x) => x.event.number++,
    (x) => (x.event.pull_request.head.repo.full_name = 'another/fork'),
    (x) => (x.prior.tree = base),
    (x) => (x.previous.identity.attempt = '7'),
    (x) => (x.prior.run = '19'),
    (x) => (x.identity.base = tree),
    (x) => (x.previous.status = 'failed'),
    (x) => x.previous.blockers.push('missing'),
    (x) => (x.previous.validation.outcome = 'failed'),
    (x) => (x.previous.producerResults.sourceChecks = 'skipped'),
    (x) => delete x.previous.jobs.selectedCheckResults.checks.lint
  ]) {
    const bad = structuredClone(input)

    mutate(bad)
    assert.equal(admitCheckHistory(bad), undefined, String(mutate))
  }
})
