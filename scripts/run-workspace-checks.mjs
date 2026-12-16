import { prepareLocalBuilds } from './ci/local-workspace-builds.mjs'
import { validFileSelection, validDirectSelection } from './ci/direct-tests.cjs'
import {
  buildArguments,
  prepareBuilds,
  runtimeIdentity,
  verifyScope
} from './ci/workspace-builds.mjs'
import { verifySuites } from './ci/workspace-suites.mjs'
import { runSuites } from './ci/run-suites.mjs'
import { runDirectTests } from './ci/direct-tests.mjs'
import {
  requireHostedPlan,
  workspaceTestTask
} from './ci/pull-request-policy.cjs'
import { executionCadence } from './ci-cadence.mjs'
import scriptSelection from './ci/ci-script-selection.cjs'
import {
  validSupervisedSelection,
  matchesScheduledFiles
} from './ci/supervised-policy.cjs'
import { validObservation, validSelection } from './ci/browser-policy.cjs'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { validateFiles } from './ci/browser-evidence.mjs'
import { ESLint } from 'eslint'
import { isDeepStrictEqual } from 'node:util'
import { physicalWorkspace } from './ci/revision-groups.cjs'
import { workspaceDispatch } from './ci/workspace-reuse.cjs'
import { runtime, checkHistoryDigest } from './ci/check-reuse.cjs'

const workspaceNamePattern = /^(?:@[a-z0-9][a-z0-9-]*\/)?[a-z0-9][a-z0-9-]*$/
const workspaceDirectoryPattern =
  /^(?:apps|packages|tools|sdk)\/[a-z0-9][a-z0-9-]*$/

function validateWorkspaceEntry(workspace) {
  const hasInvalidIdentity =
    !workspace ||
    !workspaceNamePattern.test(workspace.name ?? '') ||
    !workspaceDirectoryPattern.test(workspace.directory ?? '') ||
    !/^[a-z0-9]+$/.test(workspace.artifactId ?? '') ||
    !/^build(?::[a-z0-9-]+)?$|^react:build$/.test(workspace.buildTask ?? '')
  const hasInvalidLintSelection =
    !hasInvalidIdentity &&
    (!['lint', 'eslint'].includes(workspace.lintTask) ||
      !['full', 'not-selected'].includes(workspace.lintSelection?.mode) ||
      typeof workspace.lintSelection?.reason !== 'string' ||
      !Array.isArray(workspace.lintSelection?.inputs))
  const hasInvalidTestSelection =
    !hasInvalidIdentity &&
    !hasInvalidLintSelection &&
    (workspace.testTask !== workspaceTestTask(workspace.directory) ||
      !['full', 'related', 'files', 'not-selected'].includes(
        workspace.testSelection?.mode
      ) ||
      typeof workspace.testSelection?.reason !== 'string' ||
      !Array.isArray(workspace.testSelection?.inputs) ||
      (workspace.testSelection.mode === 'related' &&
        (workspace.testSelection.inputs.length === 0 ||
          workspace.testSelection.runner?.command !== 'vitest' ||
          !Array.isArray(workspace.testSelection.runner.args))) ||
      (workspace.testSelection.mode === 'files' &&
        !validFileSelection(workspace.directory, workspace.testSelection)))
  const hasInvalidE2eSelection =
    !hasInvalidIdentity &&
    !hasInvalidLintSelection &&
    !hasInvalidTestSelection &&
    ((workspace.e2eTask !== null &&
      workspace.e2eTask !== undefined &&
      workspace.e2eTask !== 'test:e2e:ci') ||
      !['related', 'not-selected'].includes(workspace.e2eSelection?.mode) ||
      typeof workspace.e2eSelection?.reason !== 'string' ||
      !Array.isArray(workspace.e2eSelection?.inputs) ||
      (workspace.e2eTask &&
        workspace.e2eSelection.mode === 'related' &&
        (workspace.e2eSelection.inputs.length === 0 ||
          workspace.e2eSelection.runner?.command !== 'playwright')) ||
      (!workspace.e2eTask && workspace.e2eSelection.mode !== 'not-selected'))

  if (
    hasInvalidIdentity ||
    hasInvalidLintSelection ||
    hasInvalidTestSelection ||
    hasInvalidE2eSelection
  ) {
    throw new Error('Invalid workspace matrix entry')
  }

  const expectedArtifactId = crypto
    .createHash('sha256')
    .update(workspace.name)
    .digest('hex')
    .slice(0, 16)

  if (workspace.artifactId !== expectedArtifactId) {
    throw new Error(
      'Workspace matrix artifact identity does not match its name'
    )
  }

  return workspace
}

async function executeWorkspaceChecks(
  workspace,
  { identity, relationshipMapDigest, runTask }
) {
  validateWorkspaceEntry(workspace)
  if (typeof runTask !== 'function') {
    throw new Error('Workspace task runner is required')
  }

  const record = {
    version: 1,
    identity,
    relationshipMapDigest,
    workspace: workspace.name,
    directory: workspace.directory,
    lintTask: workspace.lintTask,
    lintSelection: workspace.lintSelection,
    buildTask: workspace.buildTask,
    testTask: workspace.testTask,
    testSelection: workspace.testSelection,
    buildStatus: 'pending',
    testStatus: 'pending',
    e2eTask: workspace.e2eTask ?? null,
    e2eSelection: workspace.e2eSelection,
    e2eStatus: 'pending',
    taskSequence: [],
    status: 'pending'
  }

  try {
    if (workspace.lintSelection.mode === 'not-selected') {
      record.lintStatus = 'not-selected'
    } else {
      record.taskSequence.push(workspace.lintTask)
      record.lintResult = await runTask(
        workspace.name,
        workspace.lintTask,
        workspace.lintSelection
      )
      if (!scriptSelection.matchesLintResult(workspace, record.lintResult)) {
        throw new Error('Missing or invalid lint evidence')
      }

      record.lintStatus = 'success'
    }
  } catch {
    record.lintStatus = 'failure'
    record.buildStatus = 'skipped'
    record.testStatus = 'skipped'
    record.e2eStatus = 'skipped'
    record.status = 'failed'

    return record
  }

  try {
    record.taskSequence.push(workspace.buildTask)
    await runTask(workspace.name, workspace.buildTask)
    record.buildStatus = 'success'
  } catch {
    record.buildStatus = 'failure'
    record.testStatus = 'skipped'
    record.e2eStatus = 'skipped'
    record.status = 'failed'

    return record
  }

  try {
    if (workspace.testSelection.mode === 'not-selected') {
      record.testStatus = 'not-selected'
    } else {
      record.taskSequence.push(workspace.testTask)
      record.testResult = await runTask(
        workspace.name,
        workspace.testTask,
        workspace.testSelection
      )
      if (
        !scriptSelection.matchesTestResult(
          workspace.testSelection,
          record.testResult
        )
      ) {
        throw new Error(
          'Workspace test result does not match the selected inputs'
        )
      }

      record.testStatus = 'success'
    }
  } catch {
    record.testStatus = 'failure'
    record.status = 'failed'
    record.e2eStatus = 'skipped'

    return record
  }

  try {
    if (workspace.e2eSelection.mode === 'not-selected') {
      record.e2eStatus = 'not-selected'
    } else {
      if (!workspace.e2eTask) {
        throw new Error('Selected E2E task is missing')
      }

      record.taskSequence.push(workspace.e2eTask)
      const result = await runTask(
        workspace.name,
        workspace.e2eTask,
        workspace.e2eSelection,
        { identity, artifactId: workspace.artifactId }
      )

      record.e2eResult = result
      if (validObservation(workspace, result)) {
        record.e2eStatus = 'passed'
      } else {
        record.e2eStatus = result?.testCount > 0 ? 'failure' : 'zero-tests'
        record.status = 'failed'
      }
    }

    if (record.status === 'pending') {
      record.status = 'success'
    }
  } catch {
    record.e2eStatus = 'failure'
    record.status = 'failed'
  }

  return record
}

function resolveWorkspaceResultDirectory(
  repositoryRoot,
  configured = '.ci-workspace-results'
) {
  const directory = path.resolve(repositoryRoot, configured)

  if (!directory.startsWith(`${path.resolve(repositoryRoot)}${path.sep}`)) {
    throw new Error('Workspace results must stay inside the repository')
  }

  return directory
}

function writeWorkspaceResult(record, artifactId, repositoryRoot) {
  const directory = resolveWorkspaceResultDirectory(
    repositoryRoot,
    process.env.WORKSPACE_CHECK_RESULTS_DIRECTORY
  )

  fs.mkdirSync(directory, { recursive: true })
  const destination = path.join(directory, `${artifactId}.json`)

  fs.writeFileSync(destination, JSON.stringify(record) + '\n')

  return destination
}

function resolveWorkspaceEvidence(selected, evidence, identity, mapDigest) {
  verifyScope(evidence, identity, mapDigest)

  return admittedWorkspace(selected, evidence, identity)
}

export function resolveWorkspaceGroup(selected, evidence, identity, mapDigest) {
  verifyScope(evidence, identity, mapDigest)
  const map = evidence.relationshipMap
  const job = workspaceDispatch(evidence).map.schedule.jobs.find(
    (row) => row.name === selected.name
  )

  if (
    !job ||
    !isDeepStrictEqual(selected, job) ||
    new Set(job.members).size !== job.members.length
  ) {
    throw new Error('Unexpected workspace group for the admitted scope')
  }

  return job.members.map((name) =>
    admittedWorkspace(
      map.workspaceMatrix.find((entry) => entry.name === name),
      evidence,
      identity
    )
  )
}

function admittedWorkspace(selected, evidence, identity) {
  const matches = evidence.relationshipMap.workspaceMatrix.filter(
    (entry) =>
      entry.name === selected.name &&
      entry.directory === selected.directory &&
      entry.artifactId === selected.artifactId &&
      entry.e2eSelection.mode === selected.e2eSelection?.mode
  )

  if (matches.length !== 1) {
    throw new Error('Scheduled workspace does not match the admitted evidence')
  }

  const entry = validateWorkspaceEntry(matches[0])
  const selection = entry.e2eSelection
  const plan = evidence.relationshipMap.executionPlan

  if (identity.repository !== 'local') {
    requireHostedPlan(plan)
  }

  const scheduled = plan?.checks?.workspaces?.filter(
    (item) =>
      item.workspace === entry.name && item.directory === entry.directory
  )

  if (
    scheduled?.length !== 1 ||
    !scriptSelection.validRepositoryScriptPlan(plan) ||
    !scriptSelection.matchesWorkspacePlan(entry, scheduled[0]) ||
    (entry.directory === 'apps/asyra-bim' &&
      selection.mode !== 'not-selected') ||
    plan?.unknownRelations?.length !== 0 ||
    !validDirectSelection(entry, plan) ||
    !validSupervisedSelection(entry, plan) ||
    !matchesScheduledFiles(entry, plan.cadence) ||
    !validSelection(
      selection.mode,
      selection.inputs,
      plan?.localOnly ? 'local' : plan?.cadence,
      entry.directory
    )
  ) {
    throw new Error('Unresolved or unauthorized workspace scope')
  }

  if (selection.mode === 'related') {
    validateFiles(selection.inputs)
    if (
      !selection.inputs.every((file) => file.startsWith(entry.directory + '/'))
    ) {
      throw new Error('Foreign browser input')
    }
  }

  return entry
}

export async function runWorkspace(browserRunner) {
  const relationshipMapDigest = process.env.CI_RELATIONSHIP_MAP_DIGEST ?? ''

  if (!/^[a-f0-9]{64}$/.test(relationshipMapDigest)) {
    throw new Error('Workspace relationship map digest is unavailable')
  }

  const identity = runtimeIdentity(process.env)

  if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    process.env.HIERARCHY_PROBE_BROWSER = '0'
    if (identity.repository === 'local') {
      throw new Error('Pull requests cannot execute local workspaces')
    }
  }

  if (
    Object.values(identity).some((value) => !value) ||
    !['base', 'head', 'integration'].every((key) =>
      /^[a-f0-9]{40}$/.test(identity[key])
    )
  ) {
    throw new Error('Workspace validation identity is incomplete')
  }

  const repositoryRoot = process.cwd()
  const evidence = JSON.parse(
    fs.readFileSync(process.env.CI_SCOPE_EVIDENCE_FILE, 'utf8')
  )

  if (
    evidence.relationshipMap?.executionPlan?.cadence !==
    executionCadence(process.env)
  ) {
    throw new Error('Workspace cadence does not match this workflow')
  }

  const selected = JSON.parse(process.env.CI_WORKSPACE_MATRIX_ITEM ?? '')
  const local = identity.repository === 'local'

  if (!local) {
    checkHistoryDigest(evidence, process.env.CI_CHECK_HISTORY)
    delete process.env.CI_CHECK_HISTORY
  }

  if (
    !local &&
    (process.env.VALIDATION_WORKSPACE !== selected.name ||
      process.env.CI_LOCAL_BUILD_OWNERS)
  ) {
    throw new Error('Workspace command does not match the hosted job')
  }

  const entries = local
    ? [
        resolveWorkspaceEvidence(
          selected,
          evidence,
          identity,
          relationshipMapDigest
        )
      ]
    : resolveWorkspaceGroup(selected, evidence, identity, relationshipMapDigest)
  const [workspace] = entries

  let builds = prepareBuilds(
    evidence,
    process.env.CI_BUILD_DIGEST,
    repositoryRoot,
    workspace,
    selected.combined === true
  )

  if (process.env.CI_LOCAL_BUILD_OWNERS) {
    builds = prepareLocalBuilds(
      evidence,
      workspace,
      JSON.parse(process.env.CI_LOCAL_BUILD_OWNERS),
      repositoryRoot,
      path.dirname(process.env.CI_SCOPE_EVIDENCE_FILE)
    )
  }

  const { unitOnly, groups } = workspaceDispatch(evidence)

  for (const entry of entries) {
    const group = groups[entry.name]

    if (
      (group || unitOnly.includes(entry.name)) &&
      runtime() !== evidence.checkHistory.environment
    ) {
      throw new Error('Workspace reuse environment changed')
    }

    const record = await runEntry(physicalWorkspace(entry, group), {
      typeProof: unitOnly.includes(entry.name)
        ? evidence.checkHistory.identity
        : undefined,
      browserRunner,
      identity,
      relationshipMapDigest,
      repositoryRoot,
      builds
    })

    if (group) {
      record.groupReuse = group
    }

    record.environment = runtime()
    writeWorkspaceResult(record, entry.artifactId, repositoryRoot)
    console.log(JSON.stringify(record))
    if (record.status !== 'success') {
      process.exitCode = 1
      break
    }
  }
}

async function runEntry(
  workspace,
  {
    browserRunner,
    identity,
    relationshipMapDigest,
    repositoryRoot,
    builds,
    typeProof
  }
) {
  const expectsBrowser =
    workspace.e2eSelection.mode !== 'not-selected' ||
    (workspace.testTask === 'test:e2e:consumer' &&
      workspace.testSelection.mode !== 'not-selected')

  if (Boolean(browserRunner) !== expectsBrowser) {
    throw new Error('Incorrect workspace command for the admitted selection')
  }

  const directCounts = []
  const record = await executeWorkspaceChecks(workspace, {
    identity,
    relationshipMapDigest,

    runTask: async (name, task, selection, e2eContext) => {
      if (task === 'eslint') {
        const eslint = new ESLint({ cwd: repositoryRoot })
        const results = await eslint.lintFiles(workspace.directory)
        const output = (await eslint.loadFormatter('stylish')).format(results)

        if (output) {
          process.stdout.write(output)
        }

        if (results.some(({ errorCount }) => errorCount > 0)) {
          throw new Error('Workspace lint failed')
        }

        return {
          mode: 'full',
          executedFiles: results.map(({ filePath }) =>
            path.relative(repositoryRoot, filePath).split(path.sep).join('/')
          )
        }
      }

      if (task === 'lint') {
        execFileSync('yarn', ['workspace', name, 'lint'], {
          cwd: repositoryRoot,
          stdio: 'inherit'
        })

        return { mode: 'full' }
      }

      const additional = task === 'test:ci' && selection.additional

      const receipt = () => ({
        mode: selection.mode,
        inputs: selection.inputs,
        ...(additional ? { additional } : {}),
        ...(selection.runner?.files ? { files: selection.runner.files } : {}),
        ...(selection.runner?.types ? { types: true } : {})
      })

      if (additional) {
        directCounts.push(
          ...runDirectTests(repositoryRoot, workspace.directory, additional)
        )
      }

      if (task === 'test:ci' && typeProof) {
        const { scripts } = JSON.parse(
          fs.readFileSync(
            path.join(repositoryRoot, workspace.directory, 'package.json'),
            'utf8'
          )
        )

        verifySuites(workspace.directory, scripts, repositoryRoot)
        execFileSync('yarn', ['workspace', name, 'test:unit'], {
          cwd: repositoryRoot,
          stdio: 'inherit'
        })

        return receipt()
      }

      if (task === 'test:ci' && selection.mode === 'files') {
        if (selection.runner.command === 'suites') {
          directCounts.push(...runSuites(repositoryRoot, workspace, selection))

          return receipt()
        }

        if (selection.runner.command === 'direct') {
          directCounts.push(
            ...runDirectTests(
              repositoryRoot,
              workspace.directory,
              selection.inputs
            )
          )

          return receipt()
        }

        execFileSync(
          'yarn',
          [
            'workspace',
            name,
            selection.runner.command,
            ...(selection.runner.argumentStyle === 'positional'
              ? selection.inputs
              : selection.inputs.flatMap((file) => ['--file', file]))
          ],
          { cwd: repositoryRoot, stdio: 'inherit' }
        )

        return receipt()
      }

      if (task === 'test:ci' && selection.mode === 'related') {
        if (selection.runner.types) {
          execFileSync('yarn', ['workspace', name, 'test:types'], {
            cwd: repositoryRoot,
            stdio: 'inherit'
          })
        }

        const files = selection.inputs.map((file) =>
          path.resolve(repositoryRoot, file)
        )

        execFileSync(
          'yarn',
          [
            'workspace',
            name,
            'vitest',
            'related',
            '--run',
            ...selection.runner.args,
            '--passWithNoTests=false',
            ...files
          ],
          { cwd: repositoryRoot, stdio: 'inherit' }
        )

        return receipt()
      }

      if (task === workspace.e2eTask || task === 'test:e2e:consumer') {
        if (!browserRunner) {
          throw new Error('Explicit browser entry required')
        }

        return browserRunner(workspace, task, selection, e2eContext)
      }

      const args =
        task === workspace.buildTask
          ? buildArguments(builds, workspace)
          : ['turbo', 'run', task, `--filter=${name}`, '--concurrency=2']

      if (args.length) {
        execFileSync('yarn', args, { cwd: repositoryRoot, stdio: 'inherit' })
      }

      return task === 'test:ci' ? receipt() : { mode: 'full' }
    }
  })

  if (typeProof) {
    record.typeReuse = { from: typeProof, executed: 'test:unit' }
  }

  if (directCounts.length) {
    record.directCounts = directCounts
  }

  if (builds && !builds.combined) {
    record.buildDigest = process.env.CI_BUILD_DIGEST
  }

  return record
}

export {
  resolveWorkspaceEvidence,
  executeWorkspaceChecks,
  validateWorkspaceEntry,
  resolveWorkspaceResultDirectory
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  runWorkspace().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
