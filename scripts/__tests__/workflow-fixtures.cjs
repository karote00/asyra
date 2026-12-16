/* eslint-disable @typescript-eslint/no-require-imports */
const { requiredCases, routingFiles } = require('../ci/routing-contract.cjs')
const { relativeFile } = require('../ci/browser-policy.cjs')
const { collect, aggregate } = require('../ci/workflow-results.cjs')
const { ARTIFACT_APPS } = require('../production-artifact-targets.mjs')
const { createHash } = require('node:crypto')
const { workspaceSchedule } = require('../ci/workspace-resources.cjs')
const identity = {
  repository: 'example/project',
  base: 'a'.repeat(40),
  head: 'b'.repeat(40),
  integration: 'c'.repeat(40),
  run: '123',
  attempt: '1'
}

function workspaceEntry(
  name,
  directory,
  buildTask = `build:${directory.split('/').at(-1)}`
) {
  return {
    name,
    directory,
    buildTask,
    lintTask: 'eslint',
    e2eTask: null,
    lintSelection: { mode: 'full', inputs: [], reason: 'test fixture' },
    e2eSelection: { mode: 'not-selected', inputs: [], reason: 'no-e2e-owner' },
    testTask: 'test:ci',
    testSelection: { mode: 'full', inputs: [], reason: 'test fixture' },
    artifactId: createHash('sha256').update(name).digest('hex').slice(0, 16)
  }
}

function makeScope({
  identity: scopeIdentity = identity,
  cadence: requestedCadence,
  functionalFiles = ['e2e/delete-element.spec.ts'],
  functionalCases = [],
  workspaceMatrix = [
    workspaceEntry('@asyra/asyra-design', 'apps/asyra-design')
  ],
  e2eSuites = ['collaboration', 'functional', 'render-contracts'],
  createAppPackages = [],
  changedPaths = [],
  productionApps = [],
  postMergeApps = [],
  unknownPaths = []
} = {}) {
  const cadence =
    requestedCadence ??
    (e2eSuites.length ||
    productionApps.length ||
    workspaceMatrix.some((w) => w.e2eSelection.mode !== 'not-selected')
      ? 'daily'
      : 'change')
  const graph = workspaceMatrix.map((entry) => ({
    ...entry,
    group: entry.directory.split('/')[0],
    dependencies: []
  }))
  const frameworkDeclarationTasks = graph
    .filter(({ group }) => group === 'packages')
    .map(({ name, buildTask }) => ({ workspace: name, task: buildTask }))
  const executionPlan = {
    version: 1,
    mode: 'incremental',
    cadence,
    changedPaths,
    unknownRelations: unknownPaths,
    checks: {
      productionArtifacts: {
        bim: 'not-selected',
        apps: productionApps,
        postMergeApps,
        inputs: []
      },
      securityAudit: { mode: 'not-selected', inputs: [] },
      dependencyValidation: { mode: 'not-selected', inputs: [] },
      turboValidation: {
        mode: cadence === 'daily' ? 'full' : 'not-selected',
        inputs: []
      },
      lint: { mode: 'full', inputs: [], reason: 'test fixture' },
      repositoryScripts: {
        mode: 'files',
        tests:
          cadence === 'daily'
            ? require('../ci/ci-script-selection.cjs').dailyTests
            : ['scripts/__tests__/ci-scope.test.mjs'],
        command: 'test:scripts:ci',
        inputs: [],
        reason: 'test fixture'
      },
      naming: {
        mode: 'full',
        command: 'lint:naming',
        inputs: [],
        reason: 'test fixture'
      },
      frameworkDeclarations: {
        mode: 'not-selected',
        tasks: frameworkDeclarationTasks,
        reason: 'test fixture'
      },
      workspaces: workspaceMatrix.map((entry) => ({
        workspace: entry.name,
        directory: entry.directory,
        buildTask: entry.buildTask,
        testTask: entry.testTask,
        lintTask: entry.lintTask,
        e2eTask: entry.e2eTask,
        lint: entry.lintSelection,
        e2e: entry.e2eSelection,
        reason: 'direct-owner-input',
        tests: entry.testSelection
      })),
      e2e: {
        selected: e2eSuites,
        bimBrowser: { files: [], shards: [] },
        bimHardware: [],
        bimLandmarks: [],
        workspaces: [],
        functionalMode: e2eSuites.includes('functional')
          ? 'related'
          : 'not-selected',
        functionalFiles: e2eSuites.includes('functional')
          ? functionalFiles
          : [],
        functionalCases,
        notSelected: ['collaboration', 'functional', 'render-contracts'].filter(
          (suite) => !e2eSuites.includes(suite)
        ),
        reason: 'test fixture'
      }
    }
  }
  const relationshipMap = {
    version: 1,
    workspaceRoots: ['apps', 'packages', 'tools'],
    documentationRoots: [],
    excludedRoots: { 'create-app': 'archive-readiness' },
    workspaceGraph: graph,
    productionApps,
    dependencyEdges: [],
    frameworkDeclarationTasks,
    changedWorkspaceNames: workspaceMatrix.map(({ name }) => name),
    affectedWorkspaceNames: workspaceMatrix.map(({ name }) => name),
    workspaceMatrix,
    executionPlan,
    checkToolsRequired: true,
    createAppPackages,
    designE2ERequired: e2eSuites.length > 0,
    designE2EWorkspaceDirectory: 'apps/asyra-design',
    unknownPaths
  }

  relationshipMap.schedule = workspaceSchedule(relationshipMap)

  return {
    version: 2,
    identity: scopeIdentity,
    relationshipMap,
    relationshipMapDigest: createHash('sha256')
      .update(JSON.stringify(relationshipMap))
      .digest('hex'),
    affectedWorkspaces: workspaceMatrix.map(({ name }) => name),
    workspaceMatrix,
    executionPlan,
    frameworkPackages: workspaceMatrix
      .filter(({ directory }) => directory.startsWith('packages/'))
      .map(({ name }) => name),
    createAppPackages,
    designE2ERequired: relationshipMap.designE2ERequired,
    unknownPaths
  }
}

const designScopeEvidence = makeScope()
const names = [
  ['delete-element.spec.ts', 'Delete key removes the single selected element'],
  [
    'collaboration.spec.ts',
    'two real Asyra Design windows converge while connected and catch up through reconnect bootstrap'
  ],
  [
    'collaboration.spec.ts',
    'remote undo restores an exact nested Group with and without local tombstones'
  ]
]

function report(indices) {
  return {
    errors: [],
    suites: [
      {
        suites: [
          {
            specs: indices.map((i) => ({
              file: names[i][0],
              title: names[i][1],
              tests: [
                {
                  projectName: 'chromium',
                  expectedStatus: 'passed',
                  results: [{ status: 'passed' }]
                }
              ]
            }))
          }
        ]
      }
    ]
  }
}

function envelopes() {
  return [
    collect(report([0]), 'design', identity),
    collect(report([1, 2]), 'collaboration', identity)
  ]
}

function checkResultsFor(scope) {
  const plan = scope.relationshipMap.executionPlan

  return {
    version: 1,
    identity: scope.identity,
    relationshipMapDigest: scope.relationshipMapDigest,
    executionPlanDigest: createHash('sha256')
      .update(JSON.stringify(plan))
      .digest('hex'),
    checks: Object.fromEntries(
      ['lint', 'repositoryScripts', 'naming'].map((name) => {
        const selection = plan.checks[name]

        return [
          name,
          {
            status:
              selection.mode === 'not-selected' ? 'not-selected' : 'passed',
            mode: selection.mode,
            inputs: selection.inputs,
            ...(name === 'repositoryScripts' && selection.mode === 'files'
              ? {
                  executedTests: selection.tests,
                  ...(selection.tests.includes(routingFiles[0])
                    ? { routingCases: [...requiredCases] }
                    : {})
                }
              : {}),
            ...((name === 'lint' && selection.mode !== 'not-selected') ||
            (name === 'naming' && selection.mode === 'files')
              ? {
                  executedFiles: selection.inputs.length
                    ? selection.inputs
                    : ['.']
                }
              : {})
          }
        ]
      })
    )
  }
}

function workspaceResult(entry, scope, result = {}) {
  const selection = entry.testSelection

  return {
    version: 1,
    identity: scope.identity,
    relationshipMapDigest: scope.relationshipMapDigest,
    workspace: entry.name,
    directory: entry.directory,
    buildTask: entry.buildTask,
    testTask: entry.testTask,
    testSelection: entry.testSelection,
    lintTask: entry.lintTask,
    lintSelection: entry.lintSelection,
    ...(entry.lintSelection.mode === 'not-selected'
      ? {}
      : {
          lintResult:
            entry.lintTask === 'eslint'
              ? {
                  mode: 'full',
                  executedFiles: [entry.directory + '/src/index.ts']
                }
              : { mode: 'full' }
        }),
    lintStatus:
      entry.lintSelection.mode === 'not-selected' ? 'not-selected' : 'success',
    e2eTask: entry.e2eTask ?? null,
    e2eSelection: entry.e2eSelection,
    e2eStatus:
      entry.e2eSelection.mode === 'not-selected' ? 'not-selected' : 'passed',
    buildStatus: 'success',
    testStatus: selection.mode === 'not-selected' ? 'not-selected' : 'success',
    taskSequence:
      selection.mode === 'not-selected'
        ? [
            ...(entry.lintSelection.mode === 'not-selected'
              ? []
              : [entry.lintTask]),
            entry.buildTask
          ]
        : [
            ...(entry.lintSelection.mode === 'not-selected'
              ? []
              : [entry.lintTask]),
            entry.buildTask,
            ...(entry.testSelection.mode === 'not-selected'
              ? []
              : [entry.testTask]),
            ...(entry.e2eSelection.mode === 'not-selected'
              ? []
              : [entry.e2eTask])
          ],
    ...(selection.mode === 'not-selected'
      ? {}
      : { testResult: { mode: selection.mode, inputs: selection.inputs } }),
    ...(entry.e2eSelection.mode === 'not-selected'
      ? {}
      : {
          e2eResult: {
            mode: entry.e2eSelection.mode,
            inputs: entry.e2eSelection.inputs,
            ...(entry.e2eSelection.mode === 'related'
              ? {
                  observed: entry.e2eSelection.inputs
                    .map((f) => relativeFile(f, entry.directory))
                    .sort(),
                  caseCount: entry.e2eSelection.inputs.length,
                  caseDigest: 'a'.repeat(64)
                }
              : {}),
            reportDigest: 'a'.repeat(64),
            testCount: entry.e2eSelection.inputs.length || 1,
            passedCount: entry.e2eSelection.inputs.length || 1,
            failedCount: 0
          }
        }),
    status: 'success',
    ...result
  }
}

function assess(
  records = envelopes(),
  jobs = {},
  scope = designScopeEvidence,
  currentIdentity = identity,
  artifactRegistry = ARTIFACT_APPS
) {
  const selectedScope = scope ?? designScopeEvidence
  const matrixResults = selectedScope.relationshipMap.workspaceMatrix.map(
    (entry) => workspaceResult(entry, selectedScope)
  )
  const plan = selectedScope.relationshipMap.executionPlan
  const selectedSuites = plan.checks.e2e.selected
  const defaultCheckResults = Object.fromEntries(
    ['lint', 'repositoryScripts', 'naming'].map((name) => {
      const selection = plan.checks[name]

      return [
        name,
        {
          status: selection.mode === 'not-selected' ? 'not-selected' : 'passed',
          mode: selection.mode,
          inputs: selection.inputs,
          ...(name === 'repositoryScripts' && selection.mode === 'files'
            ? {
                executedTests: selection.tests,
                ...(selection.tests.includes(routingFiles[0])
                  ? { routingCases: [...requiredCases] }
                  : {})
              }
            : {}),
          ...((name === 'lint' && selection.mode !== 'not-selected') ||
          (name === 'naming' && selection.mode === 'files')
            ? {
                executedFiles: selection.inputs.length
                  ? selection.inputs
                  : ['.']
              }
            : {})
        }
      ]
    })
  )
  const defaultSuiteResults = Object.fromEntries(
    ['collaboration', 'functional', 'render-contracts'].map((suite) => [
      suite,
      selectedSuites.includes(suite) ? 'success' : 'skipped'
    ])
  )

  return aggregate(
    records,
    currentIdentity,
    {
      cadence: plan.cadence,
      validate: 'success',
      sourceChecks: require('../ci/ci-script-selection.cjs').sourceChecks(plan)
        .length
        ? 'success'
        : 'skipped',
      e2e: selectedSuites.length ? 'success' : 'skipped',
      designSelected: selectedScope.relationshipMap.designE2ERequired
        ? 'true'
        : 'false',
      executionPlan: plan,
      selectedCheckResults: {
        version: 1,
        identity: selectedScope.identity,
        relationshipMapDigest: selectedScope.relationshipMapDigest,
        executionPlanDigest: createHash('sha256')
          .update(JSON.stringify(plan))
          .digest('hex'),
        checks: defaultCheckResults
      },
      frameworkDeclarationResult:
        plan.checks.frameworkDeclarations.mode === 'full'
          ? 'success'
          : 'skipped',
      e2eSuiteResults: defaultSuiteResults,
      workspaceValidation: 'success',
      workspaceResults: matrixResults,
      productionArtifacts: 'skipped',
      securityAudit: 'skipped',
      dependencyValidation: 'skipped',
      turboValidation:
        plan.checks.turboValidation.mode === 'full' ? 'success' : 'skipped',
      designForwarder: 'success',
      collaborationForwarder: 'success',
      createAppReadiness: 'skipped',
      ...jobs
    },
    selectedScope,
    artifactRegistry
  )
}

module.exports = {
  identity,
  workspaceEntry,
  makeScope,
  designScopeEvidence,
  report,
  envelopes,
  checkResultsFor,
  workspaceResult,
  assess
}
