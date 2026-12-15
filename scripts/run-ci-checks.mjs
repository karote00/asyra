import { requireHostedPlan } from './ci/pull-request-policy.cjs'
import { executionCadence } from './ci-cadence.mjs'
import { presentFiles } from './ci/authored-files.mjs'
import crypto from 'node:crypto'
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

async function executeSelectedChecks(plan, runners) {
  validateExecutionPlan(plan)
  const checks = {}

  async function run(name) {
    const selection = plan.checks[name]

    if (selection.mode === 'not-selected') {
      checks[name] = {
        status: 'not-selected',
        mode: selection.mode,
        inputs: selection.inputs,
        reason: selection.reason
      }

      return
    }

    try {
      const outcome = await runners[name](selection)

      checks[name] = {
        status: outcome?.status ?? 'passed',
        mode: selection.mode,
        inputs: selection.inputs,
        ...(outcome ?? {})
      }
    } catch (error) {
      checks[name] = {
        status: 'failed',
        mode: selection.mode,
        inputs: selection.inputs,
        error: error instanceof Error ? error.message : String(error)
      }
    }
  }

  if (
    plan.cadence === 'change' &&
    !plan.localOnly &&
    plan.checks.lint.mode === 'full' &&
    plan.checks.repositoryScripts.mode === 'files'
  ) {
    await Promise.all([
      run('lint'),
      run('repositoryScripts').then(() => run('naming'))
    ])
  } else {
    for (const name of checkNames) {
      await run(name)
    }
  }

  return {
    version: 1,
    identity: runners.identity ?? {},
    relationshipMapDigest: runners.relationshipMapDigest ?? '',
    executionPlanDigest: crypto
      .createHash('sha256')
      .update(JSON.stringify(plan))
      .digest('hex'),
    checks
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
    Object.entries(identity).some(
      ([key, value]) => evidence.identity?.[key] !== value
    )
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
        CI_SHARED_EVIDENCE: path.resolve(process.env.CI_SCOPE_EVIDENCE_FILE)
      }
    })

  const result = await executeSelectedChecks(plan, {
    identity,
    relationshipMapDigest,

    lint: (selection) =>
      selection.mode === 'full' ? runFullLint() : runFileLint(selection),

    repositoryScripts: (selection) => runRepositoryScripts(selection, execute),

    naming: (selection) => {
      const files =
        selection.mode === 'full'
          ? null
          : presentFiles(selection.inputs, process.cwd())

      if (!files || files.length) {
        execute('yarn', [selection.command], { stdio: 'inherit' })
      }

      if (!files) {
        return { status: 'passed' }
      }

      return fileReceipt(selection.inputs, files)
    }
  })

  result.identity = identity
  result.relationshipMapDigest = relationshipMapDigest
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
        '| Check | Status | Mode | Reason |',
        '| --- | --- | --- | --- |',
        ...Object.entries(result.checks).map(
          ([name, check]) =>
            `| ${name} | ${check.status} | ${check.mode} | ${check.reason ?? ''} |`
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
  executeSelectedChecks,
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
