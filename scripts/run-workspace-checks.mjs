import { executionCadence } from './ci-cadence.mjs'
import scriptSelection from './ci/ci-script-selection.cjs'
import { validSupervisedSelection } from './ci/supervised-policy.cjs'
import { validObservation, validSelection } from './ci/browser-policy.cjs'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import {
  discoverBrowserCases,
  verifyBrowserCases,
  validateFiles
} from './ci/browser-evidence.mjs'
import { ESLint } from 'eslint'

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
    (workspace.testTask !== 'test:ci' ||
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
        (!(
          (workspace.testSelection.runner?.command === 'test:affected' &&
            !workspace.testSelection.runner.argumentStyle) ||
          (workspace.testSelection.runner?.command === 'test:ci' &&
            workspace.testSelection.runner.argumentStyle === 'positional')
        ) ||
          !workspace.testSelection.inputs.length ||
          workspace.testSelection.inputs.some(
            (f) =>
              !/^src\/.*\.test\.[jt]sx?$/.test(f) || f.split('/').includes('..')
          ))))
  const hasInvalidE2eSelection =
    !hasInvalidIdentity &&
    !hasInvalidLintSelection &&
    !hasInvalidTestSelection &&
    ((workspace.e2eTask !== null &&
      workspace.e2eTask !== undefined &&
      workspace.e2eTask !== 'test:e2e:ci') ||
      !['related', 'not-selected'].includes(workspace.e2eSelection?.mode) ||
      ![null, 'has:test'].includes(workspace.hasTestTask ?? null) ||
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

function runtimeIdentity(environment) {
  return {
    repository: environment.CI_SCOPE_REPOSITORY ?? '',
    base: environment.CI_SCOPE_BASE ?? '',
    head: environment.CI_SCOPE_HEAD ?? '',
    integration: environment.CI_SCOPE_INTEGRATION ?? '',
    run: environment.CI_SCOPE_RUN ?? '',
    attempt: environment.CI_SCOPE_ATTEMPT ?? ''
  }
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
    hasTestTask: workspace.hasTestTask ?? null,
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
      if (workspace.hasTestTask === 'has:test') {
        record.taskSequence.push('has:test')
        try {
          await runTask(workspace.name, 'has:test')
        } catch {
          record.testStatus = 'zero-tests'
          record.testResult = { status: 'zero-tests' }
          record.e2eStatus = 'skipped'
          record.status = 'failed'

          return record
        }
      }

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
  if (
    evidence.version !== 2 ||
    Object.entries(identity).some(
      ([key, value]) => evidence.identity?.[key] !== value
    )
  ) {
    throw new Error('Workspace evidence identity does not match this execution')
  }

  if (
    evidence.relationshipMapDigest !== mapDigest ||
    crypto
      .createHash('sha256')
      .update(JSON.stringify(evidence.relationshipMap))
      .digest('hex') !== mapDigest
  ) {
    throw new Error('Workspace evidence relationship digest does not match')
  }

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
    !validSupervisedSelection(entry, plan) ||
    !validSelection(
      selection.mode,
      selection.inputs,
      plan?.cadence,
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

async function main() {
  const relationshipMapDigest = process.env.CI_RELATIONSHIP_MAP_DIGEST ?? ''

  if (!/^[a-f0-9]{64}$/.test(relationshipMapDigest)) {
    throw new Error('Workspace relationship map digest is unavailable')
  }

  const identity = runtimeIdentity(process.env)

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

  const workspace = resolveWorkspaceEvidence(
    JSON.parse(process.env.CI_WORKSPACE_MATRIX_ITEM ?? ''),
    evidence,
    identity,
    relationshipMapDigest
  )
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

      if (task === 'has:test') {
        execFileSync('yarn', ['workspace', name, 'has:test'], {
          cwd: repositoryRoot,
          stdio: 'ignore'
        })

        return { mode: 'preflight' }
      }

      if (task === 'test:ci' && selection.mode === 'files') {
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

        return { mode: 'files', inputs: selection.inputs }
      }

      if (task === 'test:ci' && selection.mode === 'related') {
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

        return { mode: 'related', inputs: selection.inputs }
      }

      if (task === 'test:e2e:ci') {
        const resultDirectory = resolveWorkspaceResultDirectory(
          repositoryRoot,
          process.env.WORKSPACE_CHECK_RESULTS_DIRECTORY
        )

        fs.mkdirSync(resultDirectory, { recursive: true })
        const reportPath = path.join(
          resultDirectory,
          `${e2eContext.artifactId}.playwright.json`
        )
        const expected = discoverBrowserCases(
          workspace.directory,
          selection.inputs
        )
        let reportReadSuccessfully = false

        try {
          execFileSync('yarn', ['workspace', name, task, ...selection.inputs], {
            cwd: repositoryRoot,
            stdio: 'inherit',
            env: {
              ...process.env,
              PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath
            }
          })
          const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))

          const observations = playwrightObservations(report)

          const evidence = verifyBrowserCases(
            workspace.directory,
            selection.inputs,
            expected,
            report
          )

          reportReadSuccessfully = true
          const digest = crypto
            .createHash('sha256')
            .update(JSON.stringify(report))
            .digest('hex')

          return {
            mode: selection.mode,
            inputs: selection.inputs,
            ...evidence,
            reportDigest: digest,
            testCount: observations.testCount,
            passedCount: observations.passedCount,
            failedCount: observations.failedCount
          }
        } finally {
          if (reportReadSuccessfully) {
            fs.rmSync(reportPath, { force: true })
          } else {
            console.error(`Preserving failed Playwright report: ${reportPath}`)
          }
        }
      }

      execFileSync(
        'yarn',
        ['turbo', 'run', task, `--filter=${name}`, '--concurrency=2'],
        { cwd: repositoryRoot, stdio: 'inherit' }
      )

      return task === 'test:ci'
        ? { mode: 'full', inputs: selection.inputs }
        : { mode: 'full' }
    }
  })

  writeWorkspaceResult(record, workspace.artifactId, repositoryRoot)
  console.log(JSON.stringify(record))
  if (record.status !== 'success') {
    process.exitCode = 1
  }
}

function playwrightObservations(report) {
  let testCount = 0
  let passedCount = 0
  let failedCount = 0

  const visit = (suites) => {
    for (const suite of suites ?? []) {
      for (const spec of suite.specs ?? []) {
        for (const test of spec.tests ?? []) {
          for (const result of test.results ?? []) {
            if (result.status === 'passed') {
              testCount++
              passedCount++
            } else if (['failed', 'timedOut'].includes(result.status)) {
              testCount++
              failedCount++
            }
          }
        }
      }

      visit(suite.suites)
    }
  }

  visit(report?.suites)
  if (report?.errors?.length) {
    failedCount += report.errors.length
  }

  return { testCount, passedCount, failedCount }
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
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
