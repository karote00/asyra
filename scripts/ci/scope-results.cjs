/* eslint-disable @typescript-eslint/no-require-imports */
const { validSelection, validObservation } = require('./browser-policy.cjs')
const { validRepositoryScriptSelection } = require('./ci-script-selection.cjs')
const {
  identityKeys,
  isSameRunEvidence,
  e2eSuiteNames,
  hash
} = require('./browser-results.cjs')

function aggregateScope(evidence, identity, jobs, artifactRegistry) {
  const blockers = []
  const validIdentity =
    identityKeys.every(
      (key) => typeof identity[key] === 'string' && identity[key].length > 0
    ) &&
    ['base', 'head', 'integration'].every((key) =>
      /^[a-f0-9]{40}$/.test(identity[key] ?? '')
    )
  const relationshipMap = evidence?.relationshipMap
  const executionPlan = relationshipMap?.executionPlan
  const matrix = relationshipMap?.workspaceMatrix
  const graph = relationshipMap?.workspaceGraph

  const unique = (values) => new Set(values).size === values.length

  const validWorkspaceTests = (selection) =>
    selection &&
    ['full', 'related', 'files', 'not-selected'].includes(selection.mode) &&
    Array.isArray(selection.inputs) &&
    selection.inputs.every((file) => typeof file === 'string') &&
    typeof selection.reason === 'string' &&
    (selection.mode !== 'files' ||
      (selection.inputs.length > 0 &&
        ((selection.runner?.command === 'test:affected' &&
          !selection.runner.argumentStyle) ||
          (selection.runner?.command === 'test:ci' &&
            selection.runner.argumentStyle === 'positional')) &&
        selection.inputs.every(
          (file) =>
            /^src\/.*\.test\.[jt]sx?$/.test(file) &&
            !file.split('/').includes('..')
        ))) &&
    (selection.mode !== 'related' ||
      (selection.inputs.length > 0 &&
        selection.runner?.command === 'vitest' &&
        Array.isArray(selection.runner.args) &&
        selection.runner.args.every((arg) => typeof arg === 'string')))

  const lintSelection = executionPlan?.checks?.lint
  const repositoryScriptSelection = executionPlan?.checks?.repositoryScripts
  const namingSelection = executionPlan?.checks?.naming
  const frameworkDeclarationSelection =
    executionPlan?.checks?.frameworkDeclarations
  const e2eSelection = executionPlan?.checks?.e2e
  const validExecutionPlan =
    executionPlan?.version === 1 &&
    ['full', 'incremental'].includes(executionPlan.mode) &&
    Array.isArray(executionPlan.changedPaths) &&
    executionPlan.changedPaths.every((file) => typeof file === 'string') &&
    Array.isArray(executionPlan.unknownRelations) &&
    Array.isArray(executionPlan.checks?.workspaces) &&
    lintSelection &&
    ['full', 'files', 'not-selected'].includes(lintSelection.mode) &&
    Array.isArray(lintSelection.inputs) &&
    repositoryScriptSelection &&
    validRepositoryScriptSelection(repositoryScriptSelection) &&
    namingSelection &&
    ['full', 'not-selected'].includes(namingSelection.mode) &&
    namingSelection.command === 'lint:naming' &&
    Array.isArray(namingSelection.inputs) &&
    frameworkDeclarationSelection &&
    ['full', 'not-selected'].includes(frameworkDeclarationSelection.mode) &&
    Array.isArray(frameworkDeclarationSelection.tasks) &&
    e2eSelection &&
    Array.isArray(e2eSelection.selected) &&
    unique(e2eSelection.selected) &&
    validSelection(
      e2eSelection.functionalMode,
      e2eSelection.functionalFiles,
      executionPlan.cadence
    ) &&
    e2eSelection.selected.includes('functional') ===
      (e2eSelection.functionalMode !== 'not-selected') &&
    Array.isArray(e2eSelection.functionalCases) &&
    unique(e2eSelection.functionalCases.map((c) => c?.id)) &&
    e2eSelection.functionalCases.every(
      (c) =>
        c?.id &&
        c.title &&
        c.project &&
        e2eSelection.functionalFiles.includes(c.file)
    ) &&
    Array.isArray(e2eSelection.notSelected) &&
    unique(e2eSelection.notSelected) &&
    [...e2eSelection.selected, ...e2eSelection.notSelected].every((name) =>
      e2eSuiteNames.includes(name)
    ) &&
    new Set([...e2eSelection.selected, ...e2eSelection.notSelected]).size ===
      e2eSuiteNames.length &&
    e2eSuiteNames.every(
      (name) =>
        e2eSelection.selected.includes(name) !==
        e2eSelection.notSelected.includes(name)
    ) &&
    (executionPlan.mode !== 'full' ||
      (lintSelection.mode === 'full' &&
        repositoryScriptSelection.mode === 'full' &&
        namingSelection.mode === 'full' &&
        frameworkDeclarationSelection.mode === 'full' &&
        executionPlan.checks.workspaces.every(
          (workspace) => workspace.tests?.mode === 'full'
        ) &&
        e2eSelection.selected.length === e2eSuiteNames.length))
  const validMap =
    relationshipMap?.version === 1 &&
    validExecutionPlan &&
    JSON.stringify(evidence?.executionPlan) === JSON.stringify(executionPlan) &&
    JSON.stringify(executionPlan.unknownRelations) ===
      JSON.stringify(relationshipMap.unknownPaths) &&
    Array.isArray(relationshipMap.workspaceRoots) &&
    relationshipMap.workspaceRoots.length > 0 &&
    relationshipMap.workspaceRoots.every(
      (root) => typeof root === 'string' && /^[a-z][a-z0-9-]*$/.test(root)
    ) &&
    new Set(relationshipMap.workspaceRoots).size ===
      relationshipMap.workspaceRoots.length &&
    relationshipMap.excludedRoots &&
    relationshipMap.excludedRoots['create-app'] === 'archive-readiness' &&
    Array.isArray(relationshipMap.documentationRoots) &&
    relationshipMap.documentationRoots.every((root) =>
      /^docs\/[a-z0-9][a-z0-9-]*$/.test(root)
    ) &&
    unique(relationshipMap.documentationRoots) &&
    Array.isArray(graph) &&
    Array.isArray(relationshipMap.dependencyEdges) &&
    Array.isArray(relationshipMap.changedWorkspaceNames) &&
    Array.isArray(relationshipMap.affectedWorkspaceNames) &&
    Array.isArray(matrix) &&
    typeof relationshipMap.sharedValidationRequired === 'boolean' &&
    relationshipMap.sharedValidationRequired &&
    Array.isArray(relationshipMap.frameworkDeclarationTasks) &&
    typeof relationshipMap.designE2ERequired === 'boolean' &&
    Array.isArray(relationshipMap.createAppPackages) &&
    relationshipMap.createAppPackages.every((directory) =>
      /^create-app\/[a-z0-9][a-z0-9-]*$/.test(directory)
    ) &&
    Array.isArray(relationshipMap.unknownPaths) &&
    relationshipMap.unknownPaths.length === 0
  const validGraph =
    validMap &&
    graph.every(
      (workspace) =>
        workspace &&
        typeof workspace.name === 'string' &&
        /^[a-z0-9][a-z0-9-]*$|^@[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/.test(
          workspace.name
        ) &&
        typeof workspace.directory === 'string' &&
        relationshipMap.workspaceRoots.some(
          (root) =>
            workspace.directory === root ||
            workspace.directory.startsWith(root + '/')
        ) &&
        typeof workspace.group === 'string' &&
        (workspace.contentOnly === true
          ? workspace.buildTask === undefined &&
            workspace.testTask === undefined &&
            workspace.e2eTask === null &&
            Array.isArray(workspace.dependencies) &&
            workspace.dependencies.length === 0
          : typeof workspace.buildTask === 'string' &&
            workspace.testTask === 'test:ci') &&
        ['lint', 'eslint'].includes(workspace.lintTask) &&
        [null, 'has:test'].includes(workspace.hasTestTask ?? null) &&
        (workspace.e2eTask === null || workspace.e2eTask === 'test:e2e:ci') &&
        Array.isArray(workspace.dependencies)
    ) &&
    unique(graph.map(({ name }) => name)) &&
    unique(graph.map(({ directory }) => directory))
  const graphByName = new Map(
    validGraph ? graph.map((workspace) => [workspace.name, workspace]) : []
  )
  const validMatrix =
    validGraph &&
    matrix.every((entry) => {
      const workspace = graphByName.get(entry?.name)

      return (
        workspace &&
        workspace.contentOnly !== true &&
        entry.directory === workspace.directory &&
        entry.buildTask === workspace.buildTask &&
        entry.lintTask === workspace.lintTask &&
        (entry.hasTestTask ?? null) === (workspace.hasTestTask ?? null) &&
        (entry.e2eTask ?? null) === (workspace.e2eTask ?? null) &&
        ['full', 'not-selected'].includes(entry.lintSelection?.mode) &&
        validSelection(
          entry.e2eSelection?.mode,
          entry.e2eSelection?.inputs,
          executionPlan.cadence
        ) &&
        entry.testTask === workspace.testTask &&
        validWorkspaceTests(entry.testSelection) &&
        /^[a-f0-9]{16}$/.test(entry.artifactId ?? '') &&
        hash(entry.name).startsWith(entry.artifactId)
      )
    }) &&
    unique(matrix.map(({ name }) => name)) &&
    unique(matrix.map(({ artifactId }) => artifactId)) &&
    relationshipMap.affectedWorkspaceNames.every((name) =>
      graphByName.has(name)
    ) &&
    JSON.stringify(
      relationshipMap.affectedWorkspaceNames.filter(
        (name) => graphByName.get(name).contentOnly !== true
      )
    ) === JSON.stringify(matrix.map(({ name }) => name)) &&
    JSON.stringify(evidence?.workspaceMatrix) === JSON.stringify(matrix) &&
    JSON.stringify(evidence?.affectedWorkspaces) ===
      JSON.stringify(relationshipMap.affectedWorkspaceNames)
  const expectedFrameworkPackages = validMatrix
    ? matrix
        .filter(({ directory }) => directory.startsWith('packages/'))
        .map(({ name }) => name)
    : []
  const expectedFrameworkDeclarationTasks = validExecutionPlan
    ? frameworkDeclarationSelection.tasks
    : []
  const expectedWorkspacePlan = validMatrix
    ? matrix.map((entry) => {
        const planned = executionPlan.checks.workspaces.find(
          ({ workspace }) => workspace === entry.name
        )

        return (
          planned &&
          planned.directory === entry.directory &&
          planned.buildTask === entry.buildTask &&
          planned.lintTask === entry.lintTask &&
          planned.e2eTask === (entry.e2eTask ?? null) &&
          JSON.stringify(planned.lint) ===
            JSON.stringify(entry.lintSelection) &&
          JSON.stringify(planned.e2e) === JSON.stringify(entry.e2eSelection) &&
          planned.testTask === entry.testTask &&
          JSON.stringify(planned.tests) === JSON.stringify(entry.testSelection)
        )
      })
    : []
  const admitted =
    validIdentity &&
    evidence?.version === 2 &&
    isSameRunEvidence(evidence.identity, identity) &&
    validMap &&
    validMatrix &&
    expectedWorkspacePlan.length === matrix.length &&
    expectedWorkspacePlan.every(Boolean) &&
    JSON.stringify(executionPlan.checks.workspaces) ===
      JSON.stringify(
        matrix.map((entry) =>
          executionPlan.checks.workspaces.find(
            ({ workspace }) => workspace === entry.name
          )
        )
      ) &&
    JSON.stringify(frameworkDeclarationSelection.tasks) ===
      JSON.stringify(relationshipMap.frameworkDeclarationTasks) &&
    evidence.relationshipMapDigest === hash(JSON.stringify(relationshipMap)) &&
    JSON.stringify(relationshipMap.frameworkDeclarationTasks) ===
      JSON.stringify(expectedFrameworkDeclarationTasks) &&
    JSON.stringify(evidence.frameworkPackages) ===
      JSON.stringify(expectedFrameworkPackages) &&
    JSON.stringify(jobs.executionPlan) === JSON.stringify(executionPlan) &&
    JSON.stringify(evidence.createAppPackages) ===
      JSON.stringify(relationshipMap.createAppPackages) &&
    evidence.designE2ERequired === relationshipMap.designE2ERequired &&
    relationshipMap.designE2ERequired === e2eSelection.selected.length > 0 &&
    relationshipMap.designE2ERequired === (jobs.designSelected === 'true') &&
    (executionPlan.mode !== 'full' ||
      matrix.length ===
        graph.filter(({ contentOnly }) => !contentOnly).length) &&
    JSON.stringify(relationshipMap.unknownPaths) === '[]' &&
    JSON.stringify(evidence.unknownPaths) === '[]'

  if (!admitted) {
    blockers.push(
      'CI relationship map is missing, unknown, malformed, or has an incompatible source/run/attempt'
    )
  }

  const selectedCheckResults = jobs.selectedCheckResults
  const expectedCheckNames = ['lint', 'repositoryScripts', 'naming']
  const expectedExecutionPlanDigest = validExecutionPlan
    ? hash(JSON.stringify(executionPlan))
    : ''
  const checkResultsValid =
    admitted &&
    selectedCheckResults?.version === 1 &&
    isSameRunEvidence(selectedCheckResults.identity, identity) &&
    selectedCheckResults.relationshipMapDigest ===
      evidence.relationshipMapDigest &&
    selectedCheckResults.executionPlanDigest === expectedExecutionPlanDigest &&
    selectedCheckResults.checks &&
    JSON.stringify(Object.keys(selectedCheckResults.checks).sort()) ===
      JSON.stringify(expectedCheckNames.slice().sort()) &&
    expectedCheckNames.every((name) => {
      const selection = executionPlan.checks[name]
      const result = selectedCheckResults.checks[name]

      if (
        !result ||
        result.mode !== selection.mode ||
        JSON.stringify(result.inputs) !== JSON.stringify(selection.inputs)
      ) {
        return false
      }

      if (selection.mode === 'not-selected') {
        return result.status === 'not-selected'
      }

      if (name === 'repositoryScripts' && selection.mode === 'files') {
        return (
          result.status === 'passed' &&
          JSON.stringify(result.executedTests) ===
            JSON.stringify(selection.tests)
        )
      }

      if (name === 'lint') {
        if (
          result.status === 'not-selected' &&
          selection.mode === 'files' &&
          result.reason === 'no-applicable-files'
        ) {
          return (
            Array.isArray(result.executedFiles) &&
            result.executedFiles.length === 0
          )
        }

        return (
          result.status === 'passed' &&
          Array.isArray(result.executedFiles) &&
          result.executedFiles.length > 0 &&
          (selection.mode !== 'files' ||
            result.executedFiles.every((file) =>
              selection.inputs.includes(file)
            ))
        )
      }

      return result.status === 'passed'
    })

  if (!checkResultsValid) {
    blockers.push(
      'selected-checks: missing, stale, or mismatched execution results'
    )
  }

  for (const name of [
    'securityAudit',
    'dependencyValidation',
    'turboValidation'
  ]) {
    const guard = executionPlan?.checks?.[name]

    if (
      !['full', 'not-selected'].includes(guard?.mode) ||
      !Array.isArray(guard?.inputs) ||
      jobs[name] !== (guard.mode === 'full' ? 'success' : 'skipped')
    ) {
      blockers.push(`${name}: missing, failed or unexpected selected guard`)
    }
  }

  const artifactSelection = executionPlan?.checks?.productionArtifacts
  const artifactApps = artifactSelection?.apps
  const validArtifacts =
    Array.isArray(artifactApps) &&
    unique(artifactApps) &&
    Array.isArray(artifactRegistry) &&
    artifactApps.every((app) =>
      artifactRegistry.some((entry) => entry?.id === app)
    ) &&
    JSON.stringify(artifactApps) ===
      JSON.stringify(relationshipMap?.productionApps)

  if (
    !validArtifacts ||
    jobs.productionArtifacts !== (artifactApps.length ? 'success' : 'skipped')
  ) {
    blockers.push(
      'production-artifacts: missing, failed or unexpected selected producer'
    )
  }

  const declarationsSelected =
    executionPlan?.checks?.frameworkDeclarations?.mode === 'full'

  if (declarationsSelected && jobs.frameworkDeclarationResult !== 'success') {
    blockers.push('framework-declarations: selected build did not succeed')
  }

  if (!declarationsSelected && jobs.frameworkDeclarationResult !== 'skipped') {
    blockers.push(
      'framework-declarations: unselected build did not remain skipped'
    )
  }

  const selectedMatrix = validMatrix ? relationshipMap.workspaceMatrix : []
  const expectedNames = selectedMatrix.map(({ name }) => name)
  const resultRecords = Array.isArray(jobs.workspaceResults)
    ? jobs.workspaceResults
    : []
  const matrixResult = jobs.workspaceValidation

  if (selectedMatrix.length > 0 && matrixResult !== 'success') {
    blockers.push(
      'workspace-validation: selected matrix did not succeed (' +
        (matrixResult || 'missing') +
        ')'
    )
  }

  if (selectedMatrix.length === 0 && matrixResult !== 'skipped') {
    blockers.push(
      'workspace-validation: unselected matrix did not remain skipped'
    )
  }

  const byWorkspace = new Map()

  for (const record of resultRecords) {
    if (!record || typeof record.workspace !== 'string') {
      continue
    }

    const entries = byWorkspace.get(record.workspace) ?? []

    entries.push(record)
    byWorkspace.set(record.workspace, entries)
  }

  for (const entry of selectedMatrix) {
    const records = byWorkspace.get(entry.name) ?? []

    if (records.length !== 1) {
      blockers.push(entry.name + ': missing or duplicate matrix result')
      continue
    }

    const record = records[0]
    const recordValid =
      admitted &&
      record.version === 1 &&
      isSameRunEvidence(record.identity, identity) &&
      record.relationshipMapDigest === evidence.relationshipMapDigest &&
      record.directory === entry.directory &&
      record.buildTask === entry.buildTask &&
      record.lintTask === entry.lintTask &&
      JSON.stringify(record.lintSelection) ===
        JSON.stringify(entry.lintSelection) &&
      (record.e2eTask ?? null) === (entry.e2eTask ?? null) &&
      JSON.stringify(record.e2eSelection) ===
        JSON.stringify(entry.e2eSelection) &&
      record.testTask === entry.testTask &&
      (record.hasTestTask ?? null) === (entry.hasTestTask ?? null) &&
      JSON.stringify(record.testSelection) ===
        JSON.stringify(entry.testSelection) &&
      record.status === 'success' &&
      record.lintStatus ===
        (entry.lintSelection.mode === 'not-selected'
          ? 'not-selected'
          : 'success') &&
      record.buildStatus === 'success' &&
      record.testStatus ===
        (entry.testSelection.mode === 'not-selected'
          ? 'not-selected'
          : 'success') &&
      JSON.stringify(record.taskSequence) ===
        JSON.stringify([
          ...(entry.lintSelection.mode === 'not-selected'
            ? []
            : [entry.lintTask]),
          entry.buildTask,
          ...(entry.testSelection.mode === 'not-selected'
            ? []
            : [
                ...(entry.hasTestTask ? [entry.hasTestTask] : []),
                entry.testTask
              ]),
          ...(entry.e2eSelection.mode === 'not-selected' ? [] : [entry.e2eTask])
        ]) &&
      (entry.e2eSelection.mode === 'not-selected'
        ? record.e2eStatus === 'not-selected' && record.e2eResult === undefined
        : record.e2eStatus === 'passed' &&
          record.e2eResult?.mode === entry.e2eSelection.mode &&
          validObservation(entry, record.e2eResult) &&
          JSON.stringify(record.e2eResult.inputs) ===
            JSON.stringify(entry.e2eSelection.inputs) &&
          /^[a-f0-9]{64}$/.test(record.e2eResult.reportDigest ?? '') &&
          Number.isInteger(record.e2eResult.testCount) &&
          record.e2eResult.testCount > 0 &&
          record.e2eResult.passedCount === record.e2eResult.testCount &&
          record.e2eResult.failedCount === 0) &&
      (entry.testSelection.mode === 'not-selected'
        ? record.testResult === undefined
        : record.testResult?.mode === entry.testSelection.mode &&
          (!['related', 'files'].includes(entry.testSelection.mode) ||
            JSON.stringify(record.testResult.inputs) ===
              JSON.stringify(entry.testSelection.inputs)))

    if (!recordValid) {
      blockers.push(entry.name + ': invalid or unsuccessful matrix result')
    }
  }

  if (
    resultRecords.some((record) => !expectedNames.includes(record?.workspace))
  ) {
    blockers.push('workspace-validation: unexpected matrix result')
  }

  const createAppSelected =
    admitted && relationshipMap.createAppPackages.length > 0

  if (createAppSelected && jobs.createAppReadiness !== 'success') {
    blockers.push(
      'create-app-readiness: selected package check did not succeed'
    )
  }

  if (!createAppSelected && jobs.createAppReadiness !== 'skipped') {
    blockers.push(
      'create-app-readiness: unselected package check did not remain skipped'
    )
  }

  for (const name of ['designForwarder', 'collaborationForwarder']) {
    if (jobs[name] !== 'success') {
      blockers.push(name + ': required forwarder did not succeed')
    }
  }

  const failed =
    jobs.validate === 'failure' ||
    jobs.e2e === 'failure' ||
    Object.entries(jobs.e2eSuiteResults ?? {}).some(
      ([suite, result]) =>
        executionPlan?.checks?.e2e?.selected?.includes(suite) &&
        result === 'failure'
    ) ||
    Object.values(jobs.selectedCheckResults?.checks ?? {}).some(
      (result) => result?.status === 'failed'
    ) ||
    (declarationsSelected && jobs.frameworkDeclarationResult === 'failure') ||
    (selectedMatrix.length > 0 && matrixResult === 'failure') ||
    resultRecords.some(
      (record) =>
        record?.status === 'failed' ||
        record?.buildStatus === 'failure' ||
        record?.testStatus === 'failure' ||
        record?.e2eStatus === 'failure'
    ) ||
    jobs.productionArtifacts === 'failure' ||
    (createAppSelected && jobs.createAppReadiness === 'failure') ||
    jobs.designForwarder === 'failure' ||
    jobs.collaborationForwarder === 'failure'
  const passed = admitted && blockers.length === 0
  let status = 'unverified'

  if (passed) {
    status = 'passed'
  } else if (failed) {
    status = 'failed'
  }

  return {
    version: 1,
    identity,
    status,
    admitted,
    workspaceGroups: admitted
      ? [
          ...new Set(
            selectedMatrix.map(({ directory }) => directory.split('/')[0])
          )
        ].sort()
      : [],
    jobs,
    executionPlan: executionPlan ?? null,
    blockers
  }
}

module.exports = { aggregateScope }
