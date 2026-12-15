import { admittedIdentity, validFileDelta } from './ci/check-receipts.cjs'
import { runtime, reuseProof, checkHistoryDigest } from './ci/check-reuse.cjs'
import { requireHostedPlan } from './ci/pull-request-policy.cjs'
import { executionCadence } from './ci-cadence.mjs'
import { presentFiles } from './ci/authored-files.mjs'
import crypto from 'node:crypto'
import { performance } from 'node:perf_hooks'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawn } from 'node:child_process'
import scriptSelection from './ci/ci-script-selection.cjs'

import { runTestFiles } from './run-repository-tests.mjs'
const checkNames = ['lint', 'repositoryScripts', 'naming']

function validateExecutionPlan(plan) {
  if (
    !plan ||
    plan.version !== 1 ||
    !['full', 'incremental'].includes(plan.mode) ||
    !Array.isArray(plan.changedPaths) ||
    !Array.isArray(plan.unknownRelations) ||
    !plan.checks ||
    !checkNames.every((name) => plan.checks[name]) ||
    !Array.isArray(plan.checks.workspaces) ||
    !Array.isArray(plan.checks.e2e?.selected) ||
    !Array.isArray(plan.checks.e2e?.notSelected)
  ) {
    throw new Error('CI execution plan is missing or malformed')
  }

  if (plan.unknownRelations.length) {
    throw new Error('CI execution plan contains unknown relationships')
  }

  const changed = new Set(plan.changedPaths)

  for (const name of ['lint', 'naming']) {
    const selection = plan.checks[name]

    if (
      selection.mode === 'files' &&
      (!scriptSelection.validFiles(selection.inputs) ||
        selection.inputs.some((file) => !changed.has(file)))
    ) {
      throw new Error('Invalid shared file inputs for ' + name)
    }
  }

  const lint = plan.checks.lint

  if (
    !['full', 'files', 'not-selected'].includes(lint.mode) ||
    !Array.isArray(lint.inputs)
  ) {
    throw new Error('CI lint selection is missing or malformed')
  }

  if (!scriptSelection.validRepositoryScriptPlan(plan)) {
    throw new Error(
      'Invalid repository script selection or graph authorization'
    )
  }

  for (const name of ['naming']) {
    const selection = plan.checks[name]

    if (
      !['files', 'full', 'not-selected'].includes(selection.mode) ||
      !Array.isArray(selection.inputs)
    ) {
      throw new Error(`CI ${name} selection is missing or malformed`)
    }
  }

  if (plan.checks.naming.command !== 'lint:naming') {
    throw new Error('CI script selection names an unsupported command')
  }

  return plan
}

async function resolveLintFiles(selection, repositoryRoot, eslint) {
  if (selection.mode === 'full') {
    return ['.']
  }

  if (selection.mode === 'not-selected') {
    return []
  }

  const selected = []

  for (const relativePath of presentFiles(selection.inputs, repositoryRoot)) {
    const absolutePath = path.resolve(repositoryRoot, relativePath)

    if (await eslint.isPathIgnored(absolutePath)) {
      continue
    }

    if (await eslint.calculateConfigForFile(absolutePath)) {
      selected.push(absolutePath)
    }
  }

  return [...new Set(selected)].sort()
}

function fileReceipt(inputs, executedFiles) {
  const included = new Set(executedFiles)

  return {
    ...(executedFiles.length
      ? { status: 'passed' }
      : { status: 'not-selected', reason: 'no-applicable-files' }),
    executedFiles,
    excludedFiles: inputs.filter((file) => !included.has(file)).sort()
  }
}

export async function runFileLint(selection, engine) {
  if (selection.mode !== 'files') {
    throw new Error('Expected file lint selection')
  }

  const root = process.cwd()
  const eslint =
    engine ??
    new (await import('eslint')).ESLint({
      globInputPaths: false,
      overrideConfigFile: path.join(root, 'eslint.config.js')
    })
  const targets = await resolveLintFiles(selection, root, eslint)

  if (!targets.length) {
    return fileReceipt(selection.inputs, [])
  }

  const results = await eslint.lintFiles(targets)
  const files = results.map((result) => result.filePath).sort()

  if (JSON.stringify(files) !== JSON.stringify(targets)) {
    throw new Error('Incomplete or unexpected ESLint file coverage')
  }

  if (results.some((result) => result.errorCount || result.warningCount)) {
    console.log((await eslint.loadFormatter('stylish')).format(results))
  }

  if (results.some((result) => result.errorCount)) {
    throw new Error('ESLint failed on selected files')
  }

  return fileReceipt(
    selection.inputs,
    files.map((file) => path.relative(root, file))
  )
}

function runRepositoryScripts(selection, execute = execFileSync) {
  if (
    selection?.mode === 'not-selected' ||
    !scriptSelection.validRepositoryScriptSelection(selection)
  ) {
    throw new Error('CI repository script selection is missing or malformed')
  }

  if (selection.mode === 'files') {
    const routingCases = runTestFiles(selection.tests, execute)

    return {
      status: 'passed',
      executedTests: selection.tests,
      ...(routingCases ? { routingCases } : {})
    }
  }

  execute('yarn', [selection.command], { stdio: 'inherit' })

  return { status: 'passed' }
}

// Give the lint process its own output stream. The repository reporter owns
// the pipe used for its JSON receipt. Neither result can certify the other.
export function runFullLint(launch = spawn) {
  return new Promise((resolve, reject) => {
    const child = launch('yarn', ['lint'], { stdio: 'inherit' })

    child.once('error', reject)
    child.once('close', (code, signal) => {
      if (code !== 0 || signal) {
        reject(new Error('Root lint failed - ' + (signal ?? code)))

        return
      }

      resolve({ status: 'passed', executedFiles: ['.'] })
    })
  })
}

async function executeCheck(
  plan,
  name,
  runners,
  scope,
  environment = runtime()
) {
  validateExecutionPlan(plan)
  if (
    !scriptSelection.sourceChecks(plan).some((owner) => owner.name === name)
  ) {
    throw new Error('Choose one selected source check')
  }

  const start = performance.now()
  const selection = plan.checks[name]
  const reuse = scope && reuseProof(scope, name, environment)
  const result = { mode: selection.mode, inputs: selection.inputs, environment }

  try {
    if (reuse) {
      // Coverage inherits the last verified result. The delta lists only
      // paths actually processed by this attempt.
      const coverage = { ...scope.checkHistory.checks[name] }

      delete coverage.reuse
      delete coverage.delta
      Object.assign(result, coverage, { reuse })
      if (reuse.kind === 'incremental') {
        result.delta = await runners[name](
          name === 'repositoryScripts'
            ? { ...selection, tests: reuse.files }
            : {
                mode: 'files',
                inputs: reuse.files
              }
        )
        if (
          name === 'repositoryScripts'
            ? result.delta?.status !== 'passed'
            : !validFileDelta(scope, reuse, result.delta)
        ) {
          throw new Error('Incomplete incremental execution')
        }
      }
    } else {
      const observed = await runners[name](selection)

      if (!observed?.status) {
        throw new Error('Missing source check outcome')
      }

      Object.assign(result, observed)
    }
  } catch (error) {
    result.status = 'failed'
    result.error = error instanceof Error ? error.message : String(error)
  }

  result.durationMs = Math.round(performance.now() - start)

  return {
    version: 1,
    identity: runners.identity,
    relationshipMapDigest: runners.relationshipMapDigest,
    executionPlanDigest: crypto
      .createHash('sha256')
      .update(JSON.stringify(plan))
      .digest('hex'),
    checks: { [name]: result }
  }
}

async function main() {
  const identity = {
    repository: process.env.CI_SCOPE_REPOSITORY ?? '',
    base: process.env.CI_SCOPE_BASE ?? '',
    head: process.env.CI_SCOPE_HEAD ?? '',
    integration: process.env.CI_SCOPE_INTEGRATION ?? '',
    run: process.env.CI_SCOPE_RUN ?? '',
    attempt: process.env.CI_SCOPE_ATTEMPT ?? ''
  }
  const relationshipMapDigest = process.env.CI_RELATIONSHIP_MAP_DIGEST ?? ''

  if (
    Object.values(identity).some((value) => !value) ||
    !/^[a-f0-9]{64}$/.test(relationshipMapDigest)
  ) {
    throw new Error('CI check execution identity is incomplete')
  }

  const evidence = JSON.parse(
    fs.readFileSync(process.env.CI_SCOPE_EVIDENCE_FILE, 'utf8')
  )

  if (
    evidence.version !== 2 ||
    evidence.executionPlan?.cadence !== executionCadence(process.env) ||
    !evidence.relationshipMap ||
    crypto
      .createHash('sha256')
      .update(JSON.stringify(evidence.relationshipMap))
      .digest('hex') !== relationshipMapDigest ||
    JSON.stringify(evidence.executionPlan) !==
      JSON.stringify(evidence.relationshipMap.executionPlan) ||
    evidence.relationshipMapDigest !== relationshipMapDigest ||
    !admittedIdentity(evidence.identity, identity)
  ) {
    throw new Error(
      'CI scope evidence does not match the expected execution identity'
    )
  }

  const plan = evidence.executionPlan

  if (identity.repository !== 'local') {
    requireHostedPlan(plan)
  }

  const execute = (command, args, options) =>
    execFileSync(command, args, {
      ...options,
      env: {
        ...process.env,
        ...options.env,
        CI_SOURCE_CHECK_EVIDENCE: path.resolve(
          process.env.CI_SCOPE_EVIDENCE_FILE
        )
      }
    })

  checkHistoryDigest(evidence, process.env.CI_CHECK_HISTORY)
  // Descendant fixture commands have their own evidence, never an inherited proof.
  delete process.env.CI_CHECK_HISTORY
  delete process.env.CI_NAMING_DELTA
  if (process.argv.length !== 3) {
    throw new Error('Expected one source check')
  }

  const result = await executeCheck(
    plan,
    process.argv[2],
    {
      identity,
      relationshipMapDigest,

      lint: (selection) =>
        selection.mode === 'full' ? runFullLint() : runFileLint(selection),

      repositoryScripts: (selection) =>
        runRepositoryScripts(selection, execute),

      naming: (selection) => {
        const incremental =
          plan.checks.naming.mode === 'full' && selection.mode === 'files'
        const files =
          selection.mode === 'full'
            ? null
            : presentFiles(selection.inputs, process.cwd())

        if (!files || files.length) {
          const filesToTest =
            identity.repository !== 'local' && scriptSelection.namingFiles()

          if (filesToTest) {
            execute(process.execPath, ['--test', ...filesToTest], {
              ...(incremental
                ? { env: { CI_NAMING_DELTA: JSON.stringify(selection.inputs) } }
                : {}),
              stdio: 'inherit'
            })
          } else {
            execute('yarn', [selection.command], { stdio: 'inherit' })
          }
        }

        if (!files) {
          return { status: 'passed' }
        }

        return fileReceipt(selection.inputs, files)
      }
    },
    evidence
  )
  const serialized = JSON.stringify(result)

  if (process.env.CI_CHECK_RESULTS_FILE) {
    fs.writeFileSync(process.env.CI_CHECK_RESULTS_FILE, `${serialized}\n`)
  } else if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `result=${serialized}\n`)
  }

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [
        '## Selected CI checks',
        '',
        '| Check | Status | Mode | Work | Time (ms) |',
        '| --- | --- | --- | --- | ---: |',
        ...Object.entries(result.checks).map(
          ([name, check]) =>
            `| ${name} | ${check.status} | ${check.mode} | ${check.reuse?.kind ?? 'fresh'} | ${check.durationMs} |`
        ),
        ''
      ].join('\n')
    )
  }

  console.log(serialized)
  if (Object.values(result.checks).some(({ status }) => status === 'failed')) {
    process.exitCode = 1
  }
}

export {
  executeCheck,
  resolveLintFiles,
  validateExecutionPlan,
  runRepositoryScripts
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
