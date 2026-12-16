import { metadataProof, retainSelection } from './metadata-proof.mjs'
import { projectable } from './revision-groups.cjs'
import { projectInput } from './project-inputs.cjs'
import { planRevision } from './revision-impact.cjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TextDecoder, isDeepStrictEqual as same } from 'node:util'
import {
  classifyChanges,
  readCreateAppManifests,
  loadChangedPaths,
  readWorkspaceManifests,
  readWorkspaceManifestsAtCommit
} from '../ci-scope.mjs'
import { verifiedArtifacts, readResult } from './main-integration.mjs'
import { admittedWorkspaces, workspaceDispatch } from './workspace-reuse.cjs'
import { runtime } from './check-reuse.cjs'
import { admittedTools } from './installed-tools.cjs'
import { candidateHistory, probe, restore } from './checkout-tools.mjs'
import { latestSuccess } from './validation-history.cjs'
import { validPullRequestPlan } from './pull-request-policy.cjs'
import { validationRecord, digestSelection } from './validation-parity.cjs'

const sha = (value) => /^[a-f0-9]{40}$/.test(value)

const file = 'ci-scope-evidence.json'

const run = (command, ...args) =>
  execFileSync(command, args, {
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 8 * 1024 * 1024
  }).trim()

const git = (...args) => run('git', ...args)

export function admitSynchronization({
  previous,
  prior,
  current,
  event,
  parents,
  repository
}) {
  const pr = event.pull_request

  return (
    event.action === 'synchronize' &&
    pr.base.ref === 'main' &&
    pr.head.repo.full_name === repository &&
    event.number === prior.number &&
    current.pullRequest === event.number &&
    event.after === pr.head.sha &&
    event.before === prior.head &&
    current.base === pr.base.sha &&
    prior.repository === repository &&
    same(parents, [event.before, current.base]) &&
    Boolean(verifiedArtifacts(previous, prior)) &&
    same(current.selection, previous.validation.selection) &&
    same(current.environment, previous.validation.environment) &&
    current.cadence === 'change'
  )
}

// Only admit disjoint owners. Tooling, manifest, global, audit and profile
// changes stay on the normal affected-check path.
export function independentChanges(candidate, drift) {
  const plan = candidate.relationshipMap.executionPlan
  const { checks } = plan
  const delta = drift.relationshipMap.executionPlan
  const changed = new Set(plan.changedPaths)

  const eligible = (file) =>
    /^(apps|packages|sdk)\/[^/]+\/(src|lib|app|components|server|__tests__)\//.test(
      file
    ) || /^docs\/ai\/.*\.md$/.test(file)

  if (
    !validPullRequestPlan(plan) ||
    !validPullRequestPlan(delta) ||
    candidate.unknownPaths.length ||
    drift.unknownPaths.length ||
    checks.securityAudit.mode !== 'not-selected' ||
    candidate.relationshipMap.fieldscopeProfileFiles.length ||
    !changed.size ||
    !plan.changedPaths.every(eligible) ||
    !delta.changedPaths.length ||
    delta.changedPaths.some((file) => changed.has(file) || !eligible(file))
  ) {
    return false
  }

  const owners = new Set(candidate.relationshipMap.affectedWorkspaceNames)
  const tests = new Set(checks.repositoryScripts.tests)

  return (
    !drift.relationshipMap.affectedWorkspaceNames.some((w) => owners.has(w)) &&
    !(delta.checks.repositoryScripts.tests ?? []).some((f) => tests.has(f))
  )
}

function currentRecord(scope, event, env) {
  const { identity, relationshipMap, relationshipMapDigest } = scope

  assert.equal(env.GITHUB_EVENT_NAME, 'pull_request')
  assert.equal(event.action, 'synchronize')
  assert.equal(scope.version, 2)
  assert.equal(digestSelection(relationshipMap), relationshipMapDigest)
  assert.ok(validPullRequestPlan(relationshipMap.executionPlan))
  assert.deepEqual(scope.unknownPaths, [])
  assert.deepEqual(relationshipMap.unknownPaths, [])
  assert.deepEqual(scope.executionPlan, relationshipMap.executionPlan)
  assert.equal(event.pull_request.draft, false)
  assert.deepEqual(identity, {
    repository: env.GITHUB_REPOSITORY,
    run: env.GITHUB_RUN_ID,
    attempt: env.GITHUB_RUN_ATTEMPT,
    head: event.pull_request.head.sha,
    base: event.pull_request.base.sha,
    integration: env.GITHUB_SHA
  })
  assert.equal(git('rev-parse', 'HEAD'), identity.integration)
  const result = {
    version: 1,
    identity,
    selectionValid: true,
    status: 'passed',
    blockers: []
  }
  const source = { base: identity.base, tree: git('rev-parse', 'HEAD^{tree}') }

  result.validation = validationRecord({ ...scope, source }, result, {
    ...env,
    CI_PULL_REQUEST: event.number
  })

  return result
}

function previousRun(repository, event) {
  const history = JSON.parse(
    run(
      'gh',
      'api',
      'repos/' +
        repository +
        '/actions/workflows/main.yml/runs?event=pull_request&head_sha=' +
        event.before +
        '&per_page=100'
    )
  )

  if (history.total_count !== history.workflow_runs.length) {
    return
  }

  const hit = latestSuccess(history.workflow_runs, event, repository)

  if (!hit || hit.head_repository?.full_name !== repository) {
    return
  }

  const id = { run: String(hit.id), attempt: String(hit.run_attempt) }
  const previous = readResult(repository, id)

  if (!previous) {
    return
  }

  const prior = {
    ...id,
    repository,
    head: event.before,
    base: previous.identity?.base,
    tree: git('rev-parse', event.before + '^{tree}'),
    number: event.number
  }

  return { previous, prior }
}

export function admitCheckHistory({
  event,
  repository,
  identity,
  prior,
  previous,
  changes
}) {
  if (
    event.action !== 'synchronize' ||
    event.pull_request?.head?.repo?.full_name !== repository ||
    event.pull_request?.base?.ref !== 'main' ||
    event.pull_request?.base?.sha !== identity.base ||
    event.pull_request?.head?.sha !== identity.head ||
    event.after !== identity.head ||
    event.before !== prior.head ||
    prior.head === identity.head ||
    prior.base !== identity.base ||
    prior.number !== event.number ||
    prior.repository !== repository ||
    identity.repository !== repository ||
    prior.run === identity.run ||
    !sha(prior.head) ||
    !Array.isArray(changes) ||
    !verifiedArtifacts(previous, prior)
  ) {
    return
  }

  // An inert update retains one original successful producer, never a chain
  // of synthetic successes. Recheck the source and current PR independently.
  if (previous.retained) {
    const source = previous.retained

    if (
      !previous.reusedFrom ||
      !previous.inputEnvironment ||
      source.prior?.base !== prior.base ||
      source.prior.repository !== repository ||
      source.prior.number !== event.number ||
      source.prior.head === identity.head ||
      source.prior.run === identity.run ||
      !verifiedArtifacts(source.previous, source.prior) ||
      !same(
        previous.validation.selection,
        source.previous.validation.selection
      ) ||
      !same(
        previous.validation.environment,
        source.previous.validation.environment
      )
    ) {
      return
    }

    previous = source.previous
  }

  const record = previous.jobs?.selectedCheckResults

  if (
    !record ||
    !same(record.identity, previous.identity) ||
    record.version !== 1 ||
    !/^[a-f0-9]{64}$/.test(record.relationshipMapDigest) ||
    !/^[a-f0-9]{64}$/.test(record.executionPlanDigest) ||
    !same(Object.keys(record.checks ?? {}).sort(), [
      'lint',
      'naming',
      'repositoryScripts'
    ]) ||
    previous.producerResults?.sourceChecks !== 'success' ||
    previous.producerResults?.validate !== 'success' ||
    !['run', 'attempt'].every((k) => /^[1-9][0-9]*$/.test(prior[k]))
  ) {
    return
  }

  return {
    identity: previous.identity,
    selection: previous.validation.selection,
    environment: runtime(),
    contracts: previous.jobs?.contracts,
    ...(previous.jobs.testReview?.relationshipMapDigest ===
    record.relationshipMapDigest
      ? { testReview: previous.jobs.testReview }
      : {}),
    workspaces: admittedWorkspaces(previous),
    tools: admittedTools(previous),
    checks: record.checks,
    guards: Object.fromEntries(
      Object.entries(previous.jobs.guards ?? {}).filter(
        ([name, value]) =>
          previous.producerResults[name] === 'success' &&
          same(value.identity, previous.identity) &&
          value.name === name &&
          value.digest === record.relationshipMapDigest
      )
    ),
    changes
  }
}

export function revisionPaths(delta) {
  const parts = new TextDecoder('utf-8', { fatal: true })
    .decode(delta)
    .split('\0')

  assert.equal(parts.pop(), '')
  assert.equal(parts.length % 2, 0, 'Incomplete Git change')
  const changes = []
  const deleted = []
  const modified = []

  for (let i = 0; i < parts.length; i += 2) {
    if (
      !/^:(?:100644|100755|000000) (?:100644|100755|000000) /.test(parts[i])
    ) {
      return
    }

    changes.push(parts[i + 1])
    // With rename detection disabled, a move is a deletion plus an addition.
    // Only edits to an existing regular file with unchanged mode qualify.
    if (/^:(100644|100755) \1 [0-9a-f]+ [0-9a-f]+ M$/.test(parts[i])) {
      modified.push(parts[i + 1])
    } else if (parts[i].endsWith(' D')) {
      deleted.push(parts[i + 1])
    }
  }

  return { changes, deleted, modified }
}

function inspectHistory(identity, event, env) {
  if (
    !sha(event.before) ||
    event.before === identity.head ||
    env.CI_CADENCE !== 'change'
  ) {
    return
  }

  const repository = env.GITHUB_REPOSITORY

  // The shallow checkout must contain the exact predecessor. Never substitute
  // a nearby revision or reuse across a rewritten merge base.
  if (git('rev-parse', identity.head + '^1') !== event.before) {
    return
  }

  const hit = previousRun(repository, event)

  if (!hit) {
    return
  }

  const { previous, prior } = hit
  const delta = execFileSync(
    'git',
    ['diff', '--no-renames', '--raw', '-z', event.before, 'HEAD', '--'],
    { timeout: 30000, maxBuffer: 8 * 1024 * 1024 }
  )
  const paths = revisionPaths(delta)

  if (!paths) {
    return
  }

  const { changes, deleted, modified } = paths

  const unchanged = metadataProof({
    previous,
    prior,
    identity,
    event,
    changes,
    tree: git('rev-parse', 'HEAD^{tree}'),
    env
  })

  if (unchanged) {
    return { unchanged }
  }

  const history = admitCheckHistory({
    event,
    repository,
    identity,
    prior,
    previous,
    changes
  })

  if (history) {
    return { ...history, deleted, modified }
  }
}

// Inputs affecting manifests and configuration never enter this path.
export function revisionMap(history) {
  const changes = history.changes.filter(projectInput)

  if (!projectable(changes)) {
    return
  }

  const root = process.cwd()
  const manifests = readWorkspaceManifests(root)
  const cli = readCreateAppManifests(root)

  return classifyChanges(
    changes,
    manifests,
    manifests,
    cli,
    cli,
    undefined,
    undefined,
    { baseRevision: history.identity.head, repositoryRoot: root }
  ).relationshipMap
}

function checkHistory(scope, event, env) {
  currentRecord(scope, event, env)
  if (env.CI_HISTORY_PROBE) {
    return candidateHistory(env, scope.identity).history
  }

  // A missed first-attempt probe already inspected this predecessor.
  if (env.GITHUB_RUN_ATTEMPT !== '1') {
    return inspectHistory(scope.identity, event, env)
  }
}

function prepare(scope, event, env) {
  const { repository, base, head } = scope.identity

  if (
    !sha(event.before) ||
    !sha(head) ||
    !sha(base) ||
    event.after !== head ||
    event.pull_request.base.ref !== 'main'
  ) {
    return
  }

  const parents = git('show', '-s', '--format=%P', head).split(' ')

  if (!same(parents, [event.before, base])) {
    return
  }

  const current = currentRecord(scope, event, env)

  if (current.validation.tree !== git('rev-parse', head + '^{tree}')) {
    return
  }

  const delta = loadChangedPaths(event.before, head)

  // Do not let any filtered or unclassified path disappear from the proof.
  if (
    !delta.length ||
    delta.some((p) => scope.executionPlan.changedPaths.includes(p))
  ) {
    return
  }

  const root = process.cwd()
  const drift = classifyChanges(
    delta,
    readWorkspaceManifests(root),
    readWorkspaceManifestsAtCommit(event.before, root),
    undefined,
    undefined,
    undefined,
    undefined,
    { baseRevision: event.before, repositoryRoot: root }
  )

  if (
    !same([...delta].sort(), drift.executionPlan.changedPaths) ||
    !independentChanges(scope, drift)
  ) {
    return
  }

  const hit = previousRun(repository, event)

  if (!hit) {
    return
  }

  const { previous, prior } = hit

  if (
    !admitSynchronization({
      previous,
      prior,
      current: current.validation,
      event,
      parents,
      repository
    })
  ) {
    return
  }

  return { prior, parents, previous, delta, tree: current.validation.tree }
}

export function verifyProof(scope, event, env) {
  const proof = scope.synchronization

  assert.equal(digestSelection(scope), env.CI_SYNC_PROOF)
  assert.equal(
    env.CI_SYNC_JOBS,
    'success skipped skipped skipped success success success skipped skipped skipped skipped skipped skipped skipped skipped skipped'
  )
  const result = currentRecord(scope, event, env)

  if (proof.kind === 'metadata') {
    return retainSelection(scope, result, event, env)
  }

  assert.equal(proof.tree, result.validation.tree)
  assert.ok(
    admitSynchronization({
      ...proof,
      current: result.validation,
      event,
      repository: env.GITHUB_REPOSITORY
    })
  )
  result.reusedFrom = proof.prior

  return result
}

function main(env) {
  const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'))

  if (process.argv[2] === 'probe') {
    try {
      probe(event, env, inspectHistory)
    } catch {
      console.log(
        'No verified prior installation. Keeping the normal parser install.'
      )
    }

    return
  }

  if (process.argv[2] === 'restore') {
    return restore(env)
  }

  const scope = JSON.parse(fs.readFileSync(file, 'utf8'))

  if (process.argv[2] === 'prepare') {
    let proof

    if (scope.unchanged) {
      assert.equal(scope.unchanged, env.CI_HISTORY_PROBE)
      proof = checkHistory(scope, event, env).unchanged
      assert.ok(proof)
      retainSelection(
        { ...scope, synchronization: proof },
        currentRecord(scope, event, env),
        event,
        env
      )
    } else {
      try {
        proof = prepare(scope, event, env)
      } catch {
        console.log('Previous evidence unavailable. Running affected checks.')
      }
    }

    if (!proof) {
      let history

      try {
        history = checkHistory(scope, event, env)
      } catch {
        if (env.CI_HISTORY_PROBE) {
          throw new Error('Changed installation evidence')
        }

        console.log('No verified check history. Running selected commands.')
      }

      if (history && !history.unchanged) {
        history = planRevision(scope, history, undefined, revisionMap(history))
        scope.checkHistory = history
        const dispatch = workspaceDispatch(scope)
        const resources = dispatch.map.schedule
        const matrix = resources.jobs
        const restore = resources.builds.some((n) =>
          dispatch.bundle?.owners.includes(n)
        )

        fs.appendFileSync(
          env.GITHUB_OUTPUT,
          [
            'installations=' +
              JSON.stringify(history.installations?.entries ?? {}),
            'workspace_matrix=' + JSON.stringify(matrix),
            'workspace_builds=' + resources.builds.join(' '),
            'workspace_build_checkout=' + resources.buildCheckout,
            'restore_run=' + (restore ? dispatch.bundle.identity.run : ''),
            ''
          ].join('\n')
        )
        console.log(
          JSON.stringify({
            workspaceReuse: {
              run: history.identity.run,
              reused: dispatch.reused,
              groups: dispatch.groups,
              checks: history.impact.checks,
              dependencies: history.impact.dependencyWork,
              guards: history.impact.guards,
              workers: matrix.map((j) => j.members),
              prerequisites: resources.builds
            }
          })
        )
        fs.writeFileSync(file, JSON.stringify(scope))
        fs.appendFileSync(
          env.GITHUB_OUTPUT,
          'history=' + digestSelection(history) + '\n'
        )
        console.log(
          'Verified source check history from run ' + history.identity.run
        )
      }

      return
    }

    scope.synchronization = proof
    fs.writeFileSync(file, JSON.stringify(scope))
    fs.appendFileSync(
      env.GITHUB_OUTPUT,
      'proof=' + digestSelection(scope) + '\n'
    )

    return
  }

  assert.equal(process.argv[2], 'verify')
  const result = verifyProof(scope, event, env)

  fs.mkdirSync('tmp/ci-results', { recursive: true })
  fs.writeFileSync(
    'tmp/ci-results/workflow-result.json',
    JSON.stringify(result)
  )
  fs.appendFileSync(
    env.GITHUB_STEP_SUMMARY,
    'Reused independent PR checks from run ' +
      result.reusedFrom.run +
      ' after validating the current merge tree.\n'
  )
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  main(process.env)
}
