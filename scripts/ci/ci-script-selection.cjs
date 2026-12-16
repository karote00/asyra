/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS workflow result collector. */
const { routingFiles, routingRequired } = require('./routing-contract.cjs')
const { browserTests } = require('./pull-request-policy.cjs')
const { isDeepStrictEqual } = require('node:util')
const path = require('node:path')
const policy = require('../ci-relationships.json')
const { repository } = require('./test-cadence.json')
/* eslint-enable @typescript-eslint/no-require-imports */
const registeredTests = new Set(
  policy.registeredScriptTests.filter(
    (file) => !policy.namingTests.includes(file)
  )
)
const serialBuildTests = new Set(
  policy.repositoryScriptGroups.buildExecution.tests
)

const weeklyTests = new Set(
  repository.weeklyGroups.flatMap(
    (id) => policy.repositoryScriptGroups[id].tests
  )
)
const hostedTests = [...registeredTests]
const dailyTests = hostedTests.filter((file) => !weeklyTests.has(file)).sort()

const rootToolTests = new Set([
  ...repository.rootToolGroups.flatMap(
    (id) => policy.repositoryScriptGroups[id].tests
  ),
  ...Object.keys(repository.toolWorkspaces),
  ...repository.rootToolTests
])

const checkOwners = [
  { id: 'lint', name: 'lint' },
  { id: 'naming', name: 'naming' },
  { id: 'repository-tests', name: 'repositoryScripts' }
]

const fixtureGroups = Object.values(policy.repositoryScriptGroups).filter(
  (group) => group.fixtureTests
)

function fixtureGroup(file) {
  if (file.startsWith('fixtures/')) {
    return fixtureGroups.find((group) =>
      group.fixtureTests.some((pattern) => path.matchesGlob(file, pattern))
    )
  }
}

function namingFiles(command = scripts['lint:naming']) {
  const files = policy.namingTests

  return command === ['node', '--test', ...files].join(' ') ? files : null
}

function sourceChecks(plan) {
  return checkOwners
    .filter(({ name }) => plan.checks[name].mode !== 'not-selected')
    .map((owner) => ({
      ...owner,
      tools: owner.name !== 'naming' || !namingFiles()
    }))
}

function needsCheckTools(plan, archives) {
  return (
    !Array.isArray(archives) ||
    archives.length > 0 ||
    plan?.cadence !== 'change' ||
    [
      'securityAudit',
      'dependencyValidation',
      'turboValidation',
      'frameworkDeclarations'
    ].some((key) => plan.checks?.[key]?.mode !== 'not-selected') ||
    sourceChecks(plan).some((owner) => owner.tools)
  )
}

// Only known root-tool tests may use the focused install. Product builds,
// manifest checks and new test owners retain the project installation.
function checkInstall(plan) {
  if (!needsCheckTools(plan, [])) {
    return 'none'
  }

  const { checks, cadence } = plan
  const { lint, naming, repositoryScripts: scripts, turboValidation } = checks
  // The generator reads manifests from disk. Graph-only checks and their
  // TypeScript profile assertions use root tools without installing products.
  const graphOnly =
    turboValidation?.mode === 'full' &&
    Array.isArray(turboValidation.inputs) &&
    turboValidation.inputs.length > 0 &&
    policy.repositoryScriptGroups.workspaceGraph.tests.every((file) =>
      scripts.tests?.includes(file)
    )

  if (
    cadence !== 'change' ||
    (turboValidation?.mode !== 'not-selected' && !graphOnly) ||
    ['securityAudit', 'frameworkDeclarations'].some(
      (k) => checks[k]?.mode !== 'not-selected'
    ) ||
    (checks.dependencyValidation?.mode !== 'not-selected' &&
      !validDependencyWorkspaces(checks.dependencyValidation)) ||
    lint.mode === 'full' ||
    naming.mode === 'full' ||
    !validRepositoryScriptSelection(scripts) ||
    scripts.mode === 'full' ||
    scripts.tests?.some((file) => !rootToolTests.has(file))
  ) {
    return 'project'
  }

  return 'tools'
}

function validRepositoryScriptSelection(selection) {
  if (
    !selection ||
    selection.command !== 'test:scripts:ci' ||
    !Array.isArray(selection.inputs)
  ) {
    return false
  }

  if (selection.mode === 'files') {
    return (
      Array.isArray(selection.tests) &&
      selection.tests.length > 0 &&
      new Set(selection.tests).size === selection.tests.length &&
      selection.tests.every(
        (file) =>
          typeof file === 'string' &&
          (/^(?:scripts|apps|tools|\.github)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.test\.(?:mjs|cjs)$/.test(
            file
          ) ||
            /^docs\/ai\/(?:[a-zA-Z0-9_-]+\/)+plans\/__tests__\/[a-zA-Z0-9_-]+\.contract\.test\.cjs$/.test(
              file
            )) &&
          registeredTests.has(file)
      )
    )
  }

  return (
    ['full', 'not-selected'].includes(selection.mode) &&
    selection.tests === undefined
  )
}

function validRepositoryScriptPlan(plan) {
  const scripts = plan.checks.repositoryScripts

  if (!validRepositoryScriptSelection(scripts)) {
    return false
  }

  const graph = plan.checks.turboValidation?.mode === 'full'

  if (['weekly', 'release', 'full'].includes(plan.cadence)) {
    return plan.mode === 'full' && graph && scripts.mode === 'full'
  }

  if (plan.mode !== 'incremental' || scripts.mode === 'full') {
    return false
  }

  if (plan.cadence === 'daily') {
    return (
      graph &&
      scripts.mode === 'files' &&
      JSON.stringify(scripts.tests) === JSON.stringify(dailyTests)
    )
  }

  if (
    plan.cadence !== 'change' ||
    (!plan.localOnly &&
      routingRequired(plan.changedPaths) &&
      !routingFiles.every((file) => scripts.tests?.includes(file))) ||
    (!plan.localOnly && scripts.tests?.some((file) => browserTests.has(file)))
  ) {
    return false
  }

  return (
    graph ||
    !policy.repositoryScriptGroups.workspaceGraph.tests.some((file) =>
      scripts.tests?.includes(file)
    )
  )
}

function matchesWorkspacePlan(entry, planned) {
  return (
    planned?.workspace === entry.name &&
    planned.directory === entry.directory &&
    planned.buildTask === entry.buildTask &&
    planned.lintTask === entry.lintTask &&
    planned.testTask === entry.testTask &&
    planned.e2eTask === (entry.e2eTask ?? null) &&
    isDeepStrictEqual(planned.lint, entry.lintSelection) &&
    isDeepStrictEqual(planned.tests, entry.testSelection) &&
    isDeepStrictEqual(planned.e2e, entry.e2eSelection)
  )
}

function matchesLintResult(entry, result) {
  if (entry.lintSelection.mode === 'not-selected') {
    return result === undefined
  }

  if (entry.lintTask === 'eslint') {
    return (
      validFiles(result?.executedFiles) &&
      isDeepStrictEqual(result, {
        mode: 'full',
        executedFiles: result.executedFiles
      })
    )
  }

  return (
    entry.lintTask === 'lint' && isDeepStrictEqual(result, { mode: 'full' })
  )
}

function matchesTestResult(selection, result) {
  return selection.mode === 'not-selected'
    ? result === undefined
    : isDeepStrictEqual(result, {
        mode: selection.mode,
        inputs: selection.inputs,
        ...(selection.additional ? { additional: selection.additional } : {}),
        ...(selection.runner?.files ? { files: selection.runner.files } : {}),
        ...(selection.runner?.types ? { types: true } : {})
      })
}

function validFiles(files) {
  return (
    Array.isArray(files) &&
    files.length > 0 &&
    new Set(files).size === files.length &&
    files.every(
      (file) =>
        typeof file === 'string' &&
        !/[\\\0]/.test(file) &&
        !file.split('/').some((segment) => ['', '.', '..'].includes(segment))
    )
  )
}

function matchesFileResults(selection, result) {
  const { executedFiles, excludedFiles = [] } = result

  if (selection.mode === 'full') {
    return (
      result.status === 'passed' &&
      JSON.stringify(executedFiles) === '["."]' &&
      Array.isArray(excludedFiles) &&
      excludedFiles.length === 0
    )
  }

  if (
    !validFiles(selection.inputs) ||
    !Array.isArray(executedFiles) ||
    !Array.isArray(excludedFiles)
  ) {
    return false
  }

  if (
    executedFiles.length === 0
      ? result.status !== 'not-selected' ||
        result.reason !== 'no-applicable-files'
      : result.status !== 'passed'
  ) {
    return false
  }

  return (
    JSON.stringify([...executedFiles, ...excludedFiles].sort()) ===
    JSON.stringify([...selection.inputs].sort())
  )
}

// The same root manifest declares direct workspaces and wildcard families.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Shared with the CommonJS result collector.
const { scripts, workspaces, name: rootName } = require('../../package.json')

function toolWorkspaces(plan) {
  const owners = new Set()

  for (const test of plan.checks.repositoryScripts.tests ?? []) {
    if (Object.hasOwn(repository.toolWorkspaces, test)) {
      owners.add(repository.toolWorkspaces[test])
    }
  }

  const names = [rootName, ...[...owners].sort()]

  if (
    !names.every((name) => /^(?:@[a-z0-9-]+\/)?[a-z0-9][a-z0-9-]*$/.test(name))
  ) {
    throw new Error('Invalid test tool workspace')
  }

  return names
}

function validDependencyWorkspaces(selection) {
  if (
    selection?.mode !== 'workspaces' ||
    !validFiles(selection.inputs) ||
    !validFiles(selection.directories)
  ) {
    return false
  }

  const directories = new Set(selection.directories)
  const owners = new Set()

  for (const file of selection.inputs) {
    const segments = file.split('/')
    const root = segments[0]
    const length = workspaces.includes(root) ? 1 : 2
    const owner = segments.slice(0, length).join('/')

    if (
      segments.length <= length ||
      !directories.has(owner) ||
      (length === 2 && !workspaces.includes(root + '/*'))
    ) {
      return false
    }

    owners.add(owner)
  }

  return owners.size === directories.size
}

module.exports = {
  fixtureGroup,
  namingFiles,
  checkOwners,
  sourceChecks,
  checkInstall,
  needsCheckTools,
  toolWorkspaces,
  hostedTests,
  serialBuildTests,
  dailyTests,
  weeklyTests,
  validRepositoryScriptPlan,
  matchesWorkspacePlan,
  matchesTestResult,
  matchesLintResult,
  validRepositoryScriptSelection,
  validFiles,
  matchesFileResults,
  validDependencyWorkspaces
}
