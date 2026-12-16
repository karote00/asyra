import { admittedIdentity } from './ci/check-receipts.cjs'
import {
  dependencyChecks,
  dependencyWork,
  guardProof,
  runtime,
  checkHistoryDigest
} from './ci/check-reuse.cjs'
import { requireHostedPlan } from './ci/pull-request-policy.cjs'
import scriptSelection from './ci/ci-script-selection.cjs'
import { designArgs } from './ci/browser-evidence.mjs'
import { functionalFilters, executionCadence } from './ci-cadence.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'

const policy = JSON.parse(
  fs.readFileSync(new URL('./ci-relationships.json', import.meta.url), 'utf8')
)

export function readValidationPlan(evidence) {
  const map = evidence.relationshipMap
  const digest = createHash('sha256').update(JSON.stringify(map)).digest('hex')

  if (digest !== evidence.relationshipMapDigest) {
    throw new Error('Validation relationship digest does not match')
  }

  const selection = map.executionPlan.checks.e2e
  const e2eSuites = selection.selected.map((id) => {
    const command =
      policy.e2eSuites.find((suite) => suite.id === id)?.localCommand ?? null

    if (command && id === 'functional') {
      const files = functionalFilters(
        JSON.stringify(selection.functionalFiles),
        selection.functionalMode
      )

      return {
        id,
        command: {
          ...command,
          args: [
            ...command.args,
            ...designArgs(files, selection.functionalCases),
            ...files
          ],
          cases: selection.functionalCases,
          files,
          env: { ...command.env, E2E_SKIP_PERFORMANCE: 'true' }
        }
      }
    }

    return { id, command }
  })

  return {
    relationshipMap: map,
    relationshipMapDigest: digest,
    executionPlan: map.executionPlan,
    workspaceMatrix: map.workspaceMatrix,
    profileFiles: map.fieldscopeProfileFiles,
    profileCommand: map.fieldscopeProfileCommand,
    e2eSuites,
    unresolved: [
      ...map.executionPlan.unknownRelations,
      ...e2eSuites
        .filter(({ command }) => !command)
        .map(({ id }) => `No local E2E command contract: ${id}`)
    ]
  }
}

// Both local execution and CI adapters consume this ordered inventory. Workspace,
// profile and browser owners retain their own supervision and result contracts.
export function validationCheckCommands(
  plan,
  outputDirectory,
  repositoryRoot,
  executionIdentity
) {
  if (plan.unresolved.length) {
    throw new Error(
      `Unresolved local obligations: ${plan.unresolved.join(', ')}`
    )
  }

  if (executionIdentity.repository !== 'local') {
    requireHostedPlan(plan.executionPlan)
  }

  const checks = plan.executionPlan.checks
  const commands = []

  const add = (id, executable, args, env = {}, evidence = { type: 'exit' }) =>
    commands.push({ id, executable, args, env, evidence })

  const identity = {
    ...Object.fromEntries(
      Object.entries(executionIdentity).map(([key, value]) => [
        `CI_SCOPE_${key.toUpperCase()}`,
        value
      ])
    ),
    ...(executionIdentity.repository === 'local'
      ? { CI_CADENCE: plan.executionPlan.cadence }
      : {}),
    CI_RELATIONSHIP_MAP_DIGEST: plan.relationshipMapDigest
  }

  for (const [name, id, command] of [
    ['securityAudit', 'security-audit', 'security:audit'],
    ['dependencyValidation', 'dependencies', 'deps:validate'],
    ['turboValidation', 'build-graph', 'gen:turbo:check']
  ]) {
    const selection = checks[name]

    if (name === 'dependencyValidation' && selection.mode === 'workspaces') {
      const dirs = selection.directories

      if (!scriptSelection.validDependencyWorkspaces(selection)) {
        throw new Error('Missing or invalid dependency workspace selection')
      }

      add(id, process.execPath, [
        'scripts/deps-validate.js',
        ...dirs.flatMap((dir) => ['--workspace', dir])
      ])
    } else if (selection.mode === 'full') {
      add(id, 'yarn', [command])
    } else if (selection.mode !== 'not-selected') {
      throw new Error('Invalid validation selection for ' + name)
    }
  }

  if (
    checks.frameworkDeclarations.mode !== 'not-selected' &&
    checks.frameworkDeclarations.tasks.length
  ) {
    add('declarations', 'yarn', [
      'turbo',
      'run',
      ...new Set(checks.frameworkDeclarations.tasks.map(({ task }) => task)),
      '--concurrency=2'
    ])
  }

  for (const { id, name } of scriptSelection.sourceChecks(plan.executionPlan)) {
    const resultPath = path.join(outputDirectory, id + '.json')

    add(
      id,
      process.execPath,
      ['scripts/run-ci-checks.mjs', name],
      {
        ...identity,
        CI_SCOPE_EVIDENCE_FILE: path.join(
          outputDirectory,
          'scope-evidence.json'
        ),
        CI_CHECK_RESULTS_FILE: resultPath
      },
      { type: 'source-check', name, path: resultPath }
    )
  }

  for (const workspace of plan.workspaceMatrix) {
    const directory = path.join(outputDirectory, 'workspaces')

    add(
      workspace.name,
      process.execPath,
      [
        workspace.e2eSelection.mode !== 'not-selected' ||
        (workspace.testTask === 'test:e2e:consumer' &&
          workspace.testSelection.mode !== 'not-selected')
          ? 'scripts/ci/run-browser-workspace.mjs'
          : 'scripts/run-workspace-checks.mjs'
      ],
      {
        ...identity,
        CI_SCOPE_EVIDENCE_FILE: path.join(
          outputDirectory,
          'scope-evidence.json'
        ),
        CI_WORKSPACE_MATRIX_ITEM: JSON.stringify(workspace),
        WORKSPACE_CHECK_RESULTS_DIRECTORY: directory
      },
      {
        type: 'workspace',
        path: path.join(directory, `${workspace.artifactId}.json`),
        workspace: workspace.name
      }
    )
  }

  if (plan.profileFiles?.length) {
    add('fieldscope-profiles', plan.profileCommand[0], [
      ...plan.profileCommand.slice(1),
      ...plan.profileFiles.flatMap((file) => ['--file', file])
    ])
  }

  const browser = checks.e2e.bimBrowser

  if (browser.files.length) {
    const id = 'e2e-bim-browser'
    const reportPath = path.join(outputDirectory, id + '.json')

    add(
      id,
      'yarn',
      ['workspace', '@asyra/asyra-bim', 'test:e2e:ci', ...browser.files],
      { PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath },
      {
        type: 'playwright',
        path: reportPath,
        files: browser.files,
        directory: 'apps/asyra-bim'
      }
    )
  }

  for (const model of checks.e2e.bimLandmarks) {
    const id = 'e2e-bim-landmark-' + model
    const reportPath = path.join(outputDirectory, id + '.json')

    add(
      id,
      'yarn',
      ['workspace', '@asyra/asyra-bim', 'test:e2e:ci', '--landmark', model],
      { PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath },
      { type: 'playwright', path: reportPath }
    )
  }

  for (const { id, command } of plan.e2eSuites) {
    const reportPath = path.join(outputDirectory, `${id}.json`)

    add(
      `e2e-${id}`,
      command.executable,
      command.args,
      {
        ...command.env,
        ...(command.evidence === 'playwright'
          ? { PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath }
          : {})
      },
      {
        type: command.evidence,
        path: reportPath,
        ...(command.files?.length
          ? { files: command.files, cases: command.cases }
          : {})
      }
    )
  }

  return commands
}

export function dependencyCommand({
  directories,
  files = [],
  fullDirectories = []
}) {
  return {
    executable: process.execPath,
    args: [
      'scripts/deps-validate.js',
      ...directories.flatMap((dir) => [
        fullDirectories.includes(dir) ? '--full-workspace' : '--workspace',
        dir
      ]),
      ...files.flatMap((file) => ['--file', file])
    ]
  }
}

function main() {
  const evidenceFile = process.env.CI_SCOPE_EVIDENCE_FILE
  const evidence = JSON.parse(fs.readFileSync(evidenceFile, 'utf8'))
  const keys = ['repository', 'base', 'head', 'integration', 'run', 'attempt']

  const current = Object.fromEntries(
    keys.map((key) => [key, process.env['CI_SCOPE_' + key.toUpperCase()]])
  )

  if (
    evidence.version !== 2 ||
    evidence.relationshipMap?.executionPlan?.cadence !==
      executionCadence(process.env) ||
    !admittedIdentity(evidence.identity, current) ||
    evidence.relationshipMapDigest !== process.env.CI_RELATIONSHIP_MAP_DIGEST
  ) {
    throw new Error(
      'Validation evidence does not match the expected execution identity'
    )
  }

  const commands = validationCheckCommands(
    readValidationPlan(evidence),
    path.dirname(evidenceFile),
    process.cwd(),
    current
  )
  const [option, id, ...extra] = process.argv.slice(2)
  let command = commands.find((entry) => entry.id === id)

  if (option !== '--check' || extra.length || !command) {
    throw new Error('Choose an admitted validation check with --check <id>')
  }

  const guard = Object.hasOwn(dependencyChecks, id)
    ? dependencyChecks[id]
    : null
  const environment = runtime()

  if (guard) {
    checkHistoryDigest(evidence, process.env.CI_CHECK_HISTORY)
  }

  const from = guard ? guardProof(evidence, guard, environment) : undefined

  const work = dependencyWork(evidence, guard, environment)

  if (work) {
    command = dependencyCommand(work)
  }

  if (!from) {
    execFileSync(command.executable, command.args, {
      stdio: 'inherit',
      env: {
        ...process.env,
        ...command.env,
        CI_SCOPE_EVIDENCE_FILE: evidenceFile,
        ...(process.env.CI_CHECK_RESULTS_FILE
          ? { CI_CHECK_RESULTS_FILE: process.env.CI_CHECK_RESULTS_FILE }
          : {}),
        ...(process.env.WORKSPACE_CHECK_RESULTS_DIRECTORY
          ? {
              WORKSPACE_CHECK_RESULTS_DIRECTORY:
                process.env.WORKSPACE_CHECK_RESULTS_DIRECTORY
            }
          : {}),
        ...(process.env.CI_WORKSPACE_MATRIX_ITEM
          ? { CI_WORKSPACE_MATRIX_ITEM: process.env.CI_WORKSPACE_MATRIX_ITEM }
          : {})
      }
    })
  }

  if (guard && process.env.GITHUB_OUTPUT) {
    const receipt = {
      identity: current,
      digest: evidence.relationshipMapDigest,
      name: guard,
      environment,
      status: 'success',
      from,
      work
    }
    const result = JSON.stringify(receipt)

    console.log(result)
    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'receipt=' + result + '\n')
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main()
}
