import { validFileSelection, validDirectSelection } from './direct-tests.cjs'
import { verifyScope } from './workspace-builds.mjs'
import { requireHostedPlan, workspaceTestTask } from './pull-request-policy.cjs'
import scriptSelection from './ci-script-selection.cjs'
import {
  validSupervisedSelection,
  matchesScheduledFiles
} from './supervised-policy.cjs'
import { validObservation, validSelection } from './browser-policy.cjs'
import crypto from 'node:crypto'
import path from 'node:path'
import { validateFiles } from './browser-evidence.mjs'
import { isDeepStrictEqual } from 'node:util'
import { workspaceDispatch } from './workspace-reuse.cjs'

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

export {
  resolveWorkspaceEvidence,
  executeWorkspaceChecks,
  validateWorkspaceEntry,
  resolveWorkspaceResultDirectory
}
