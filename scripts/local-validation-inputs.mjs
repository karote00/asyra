import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { sourceChecksOnly } from './ci/pull-request-policy.cjs'
import { localBrowserCommands } from './ci/local-browser.mjs'
import {
  readValidationPlan,
  validationCheckCommands
} from './validation-checks.mjs'
import {
  relationshipPolicy,
  classifyChanges,
  readWorkspaceManifests,
  readWorkspaceManifestsAtCommit,
  readCreateAppManifests,
  readCreateAppManifestsAtCommit,
  readDocumentationDirectories,
  readDocumentationDirectoriesAtCommit
} from './ci-scope.mjs'

const fingerprint = (value) => createHash('sha256').update(value).digest('hex')

export function readGit(repositoryRoot, args) {
  try {
    return execFileSync('git', args, {
      cwd: repositoryRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024
    })
  } catch {
    throw new Error(`Git input could not be resolved: ${args[0]}`)
  }
}

function fileFingerprint(repositoryRoot, relativePath) {
  const absolutePath = path.resolve(repositoryRoot, relativePath)

  if (!absolutePath.startsWith(`${repositoryRoot}${path.sep}`)) {
    throw new Error('Git input escapes the repository')
  }

  let stat

  try {
    stat = fs.lstatSync(absolutePath)
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error
    }

    return { path: relativePath, kind: 'missing' }
  }

  const mode = stat.mode & 0o777

  if (stat.isSymbolicLink()) {
    return {
      path: relativePath,
      kind: 'symlink',
      mode,
      digest: fingerprint(fs.readlinkSync(absolutePath))
    }
  }

  if (!stat.isFile()) {
    throw new Error(`Unsupported local input kind: ${relativePath}`)
  }

  return {
    path: relativePath,
    kind: 'file',
    mode,
    digest: fingerprint(fs.readFileSync(absolutePath))
  }
}

export function collectLocalInputs({
  repositoryRoot = process.cwd(),
  base
} = {}) {
  repositoryRoot = path.resolve(repositoryRoot)

  const git = (...args) => readGit(repositoryRoot, args)

  const headRevision = git('rev-parse', '--verify', 'HEAD^{commit}').trim()
  const baseRevision = base
    ? git(
        'rev-parse',
        '--verify',
        '--end-of-options',
        `${base}^{commit}`
      ).trim()
    : git('merge-base', headRevision, 'refs/remotes/origin/main').trim()
  const sources = [
    git(
      'diff',
      '--name-only',
      '-z',
      '--no-renames',
      baseRevision,
      headRevision,
      '--'
    ),
    git('diff', '--cached', '--name-only', '-z', '--no-renames', '--'),
    git('diff', '--name-only', '-z', '--no-renames', '--'),
    git('ls-files', '--others', '--exclude-standard', '-z')
  ]
  const changedPaths = [
    ...new Set(sources.flatMap((source) => source.split('\0').filter(Boolean)))
  ].sort()
  const files = changedPaths.map((name) =>
    fileFingerprint(repositoryRoot, name)
  )
  // Index contents can change while the working files and path set stay equal.
  const indexDigest = fingerprint(git('ls-files', '--stage', '-z'))
  const inputs = {
    clean: sources.slice(1).every((s) => !s),
    baseRevision,
    headRevision,
    indexDigest,
    changedPaths,
    files
  }

  return { ...inputs, identity: fingerprint(JSON.stringify(inputs)) }
}

export function candidateScope(repositoryRoot, inputs, options = {}) {
  return classifyChanges(
    inputs.changedPaths,
    readWorkspaceManifests(repositoryRoot),
    readWorkspaceManifestsAtCommit(inputs.baseRevision, repositoryRoot),
    readCreateAppManifests(repositoryRoot),
    readCreateAppManifestsAtCommit(inputs.baseRevision, repositoryRoot),
    readDocumentationDirectories(repositoryRoot),
    readDocumentationDirectoriesAtCommit(inputs.baseRevision, repositoryRoot),
    {
      cadence: 'change',
      ...options,
      baseRevision: inputs.baseRevision,
      repositoryRoot
    }
  )
}

export function selectLocalValidation({
  repositoryRoot = process.cwd(),
  inputs,
  full = false,
  e2e = false
}) {
  if (e2e && full) {
    throw new Error('Cannot combine --e2e with --full')
  }

  const scope = candidateScope(repositoryRoot, inputs, {
    local: true,
    sourceOnly: !e2e,
    e2eOnly: e2e,
    cadence: full ? 'full' : 'change'
  })
  const selected = readValidationPlan(scope)

  return {
    ...selected,
    e2eOnly: e2e,
    version: 1,
    authority: 'local',
    inputs,
    e2eOwners: selected.workspaceMatrix.map(
      ({ name, e2eTask, e2eSelection }) => ({
        workspace: name,
        status: e2eTask ? e2eSelection.mode : 'not-defined'
      })
    )
  }
}

// Compare the target-only delta with the PR's own affected consumers. Read
// the target as the old side of the planner so no checkout or target code runs.
export function checkTarget(
  repositoryRoot,
  inputs,
  target = 'refs/remotes/origin/main'
) {
  const git = (...args) => readGit(repositoryRoot, args).trimEnd()

  const head = inputs.headRevision
  const tip = git(
    'rev-parse',
    '--verify',
    '--end-of-options',
    target + '^{commit}'
  )
  const base = git('merge-base', head, tip)

  if (tip === base) {
    return
  }

  const targetPaths = git(
    'diff',
    '--name-only',
    '--no-renames',
    '-z',
    base,
    tip,
    '--'
  )
    .split('\0')
    .filter(Boolean)
  const sourcePaths = git(
    'diff',
    '--name-only',
    '--no-renames',
    '-z',
    base,
    head,
    '--'
  )
    .split('\0')
    .filter(Boolean)
  const shared = targetPaths.find(
    (file) =>
      sourcePaths.includes(file) ||
      Object.values(relationshipPolicy.browserCadence.runnerInputs)
        .flat()
        .includes(file) ||
      /^(?:\.github\/workflows\/main\.yml|scripts\/(?:ci-scope\.mjs|ci-relationships\.json|ci-input-impact\.mjs|validation-checks\.mjs|run-(?:ci|workspace)-checks\.mjs|ci\/(?:test-cadence\.json|pull-request-policy\.cjs)))$/.test(
        file
      )
  )

  const stop = (owner) => {
    throw new Error(
      'Target changes affect ' +
        owner +
        '. Rebase and revalidate before handoff.'
    )
  }

  if (shared) {
    stop(shared)
  }

  const scope = (revision, changedPaths) =>
    selectLocalValidation({
      repositoryRoot,
      inputs: { ...inputs, baseRevision: revision, changedPaths }
    })

  const candidate = scope(base, sourcePaths)
  const drift = scope(tip, targetPaths)
  const owners = new Set(candidate.relationshipMap.affectedWorkspaceNames)
  const owner = drift.relationshipMap.affectedWorkspaceNames.find((name) =>
    owners.has(name)
  )

  if (owner) {
    stop(owner)
  }

  const tests = candidate.executionPlan.checks.repositoryScripts.tests ?? []
  const common = drift.executionPlan.checks.repositoryScripts.tests?.find(
    (file) => tests.includes(file)
  )

  if (common) {
    stop(common)
  }
}

function localExecutionIdentity(plan, outputDirectory) {
  return {
    repository: 'local',
    base: plan.inputs.baseRevision,
    head: plan.inputs.headRevision,
    integration: plan.inputs.headRevision,
    run: path.basename(outputDirectory),
    attempt: '1'
  }
}

export function writeLocalValidationEvidence(plan, commands, outputDirectory) {
  fs.mkdirSync(outputDirectory, { recursive: true, mode: 0o700 })
  fs.writeFileSync(
    path.join(outputDirectory, 'plan.json'),
    JSON.stringify({ ...plan, commands }, null, 2) + '\n',
    { mode: 0o600 }
  )
  fs.writeFileSync(
    path.join(outputDirectory, 'scope-evidence.json'),
    JSON.stringify(
      {
        version: 2,
        identity: localExecutionIdentity(plan, outputDirectory),
        relationshipMapDigest: plan.relationshipMapDigest,
        relationshipMap: plan.relationshipMap,
        executionPlan: plan.executionPlan
      },
      null,
      2
    ) + '\n',
    { mode: 0o600 }
  )
}

export function localCheckCommands(
  plan,
  outputDirectory,
  repositoryRoot = process.cwd()
) {
  if (!plan.e2eOnly && !sourceChecksOnly(plan.executionPlan)) {
    throw new Error('Browser work requires explicit local E2E selection')
  }

  const commands = validationCheckCommands(
    plan,
    outputDirectory,
    repositoryRoot,
    localExecutionIdentity(plan, outputDirectory)
  )

  return plan.e2eOnly ? localBrowserCommands(plan, commands) : commands
}
