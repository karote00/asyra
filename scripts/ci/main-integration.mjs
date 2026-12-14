import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ARTIFACT_APPS,
  validArtifactPartition
} from '../production-artifact-targets.mjs'
import {
  artifactImpact,
  loadChangedPaths,
  readWorkspaceManifests,
  readWorkspaceManifestsAtCommit,
  readCreateAppManifests,
  readCreateAppManifestsAtCommit,
  readDocumentationDirectories,
  readDocumentationDirectoriesAtCommit
} from '../ci-scope.mjs'
import history from './validation-history.cjs'
import parity from './validation-parity.cjs'

const sha = (value) => /^[a-f0-9]{40}$/.test(value)

const ids = ARTIFACT_APPS.map((app) => app.id)
const options = { encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024 }

const git = (...args) => execFileSync('git', args, options).trim()

export function verifiedArtifacts(result, expected) {
  const record = result?.validation
  const identity = result?.identity

  if (
    !record ||
    !expected.number ||
    !sha(expected.tree) ||
    !sha(expected.base)
  ) {
    return null
  }

  if (
    result?.status !== 'passed' ||
    result.selectionValid !== true ||
    result.blockers?.length !== 0 ||
    !sha(identity?.integration) ||
    !['repository', 'head', 'base', 'run', 'attempt'].every(
      (key) => identity[key] === expected[key]
    ) ||
    record?.pullRequest !== expected.number ||
    record.run !== expected.run ||
    record.base !== expected.base ||
    record.tree !== expected.tree ||
    record.cadence !== 'change' ||
    record.outcome !== 'passed' ||
    record.failures?.length !== 0 ||
    !validArtifactPartition(record.artifacts) ||
    parity.digestSelection(record.artifacts) !==
      record.selection?.productionArtifacts
  ) {
    return null
  }

  return record.artifacts
}

// Process merges in order. A newer direct verification covers earlier pending
// smoke. A later dependency change can invalidate the same application again.
export function pendingApps(changes) {
  const pending = new Set()

  for (const change of changes) {
    assert.ok(validArtifactPartition(change), 'Invalid artifact partition')
    for (const app of change.apps) {
      pending.delete(app)
    }

    for (const app of change.postMergeApps) {
      pending.add(app)
    }
  }

  return ids.filter((id) => pending.has(id))
}

export function pendingCommits(head, successes, command = git) {
  assert.ok(sha(head))
  // An older rerun may already be covered by a newer successful push.
  const lineage = command(
    'rev-list',
    '--first-parent',
    'refs/remotes/origin/main'
  ).split('\n')
  const start = lineage.indexOf(head)

  assert.ok(start >= 0, 'Push is outside the current main history')
  assert.ok(lineage.every(sha))
  const covered = new Set(successes)
  const cursor = lineage.findIndex((commit) => covered.has(commit))

  if (cursor >= 0) {
    return lineage.slice(start, cursor).reverse()
  }

  // Bootstrap at introduction of this workflow, even if GitHub already
  // replaced its first pending run. Never guess from the last push payload.
  const first = command(
    'log',
    '--first-parent',
    '--diff-filter=A',
    '-1',
    '--format=%H',
    head,
    '--',
    '.github/workflows/main-integration.yml'
  )
  const index = lineage.indexOf(first)

  assert.ok(
    index >= start && successes.length === 0,
    'Missing main integration checkpoint'
  )

  return lineage.slice(start, index + 1).reverse()
}

function readResult(repository, { run, attempt }) {
  const root = path.resolve('tmp/ci-results')

  fs.mkdirSync(root, { recursive: true })
  const destination = fs.mkdtempSync(path.join(root, 'pr-'))

  try {
    execFileSync(
      'gh',
      [
        'run',
        'download',
        run,
        '--repo',
        repository,
        '--name',
        'workflow-result-' + run + '-' + attempt,
        '--dir',
        destination
      ],
      options
    )
    const file = path.join(destination, 'workflow-result.json')
    const stat = fs.lstatSync(file)

    if (stat.isFile() && stat.size <= 4 * 1024 * 1024) {
      return JSON.parse(fs.readFileSync(file, 'utf8'))
    }
  } catch {
    console.log('PR evidence unavailable for run ' + run)
  } finally {
    fs.rmSync(destination, { recursive: true, force: true })
  }

  return null
}

function impact(base, commit) {
  const root = process.cwd()

  return artifactImpact(
    loadChangedPaths(base, commit),
    readWorkspaceManifests(root),
    readWorkspaceManifestsAtCommit(base, root),
    {
      baseRevision: base,
      templates: readCreateAppManifests(root),
      baseTemplates: readCreateAppManifestsAtCommit(base, root),
      docs: readDocumentationDirectories(root),
      baseDocs: readDocumentationDirectoriesAtCommit(base, root)
    }
  )
}

export function planCommit(
  { repository, commit, base, tree },
  lookup,
  read = readResult,
  select = impact
) {
  const match = history.findRun({ repository, commit }, lookup)

  if (match) {
    const proof = verifiedArtifacts(read(repository, match), {
      ...match,
      repository,
      base,
      tree
    })

    if (proof) {
      return {
        apps: proof.apps,
        postMergeApps: proof.postMergeApps,
        reason: 'Verified PR #' + match.number
      }
    }
  }

  // A PR with an unmatched receipt cannot cancel pending work or authorize a
  // PR rerun. Direct changes have no PR owner for the affected artifact smoke.
  const { apps, postMergeApps } = select(base, commit)

  return {
    apps: [],
    postMergeApps: match ? postMergeApps : [...apps, ...postMergeApps],
    reason: match
      ? 'Unverified PR - transitive consumers only'
      : 'No successful PR - affected artifacts only'
  }
}

function main(env) {
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: head } = env

  assert.equal(env.GITHUB_EVENT_NAME, 'push')
  assert.equal(env.GITHUB_REF, 'refs/heads/main')
  assert.equal(git('rev-parse', 'HEAD'), head)

  const lookup = (route) =>
    JSON.parse(
      execFileSync('gh', ['api', 'repos/' + repository + '/' + route], options)
    )

  const runs = lookup(
    'actions/workflows/main-integration.yml/runs?branch=main&event=push&status=success&per_page=100'
  ).workflow_runs
  const successes = runs
    .filter(
      (run) =>
        run.event === 'push' &&
        run.head_branch === 'main' &&
        run.repository.full_name === repository &&
        run.conclusion === 'success' &&
        sha(run.head_sha)
    )
    .map((run) => run.head_sha)
  const changes = pendingCommits(head, successes).map((commit) => {
    const base = git('rev-parse', commit + '^1')
    const tree = git('rev-parse', commit + '^{tree}')

    return { ...planCommit({ repository, commit, base, tree }, lookup), commit }
  })
  const apps = pendingApps(changes)

  fs.appendFileSync(
    env.GITHUB_STEP_SUMMARY,
    [
      '### Main integration',
      ...changes.map((change) => '- ' + change.commit + ' - ' + change.reason),
      'Pending production smoke - ' + (apps.join(', ') || 'none'),
      ''
    ].join('\n')
  )
  fs.appendFileSync(
    env.GITHUB_OUTPUT,
    'post_merge_apps=' + JSON.stringify(apps) + '\n'
  )
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main(process.env)
}
