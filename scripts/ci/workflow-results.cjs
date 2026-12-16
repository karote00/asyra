/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const {
  validationRecord,
  validationSummary
} = require('./validation-parity.cjs')
const {
  hash,
  identityKeys,
  isSameRunEvidence,
  e2eSuiteNames,
  classify,
  collect,
  inventory
} = require('./browser-results.cjs')
const { sourceChecks } = require('./ci-script-selection.cjs')
const { collectChecks } = require('./check-receipts.cjs')
const { checkHistoryDigest, readGuardReceipts } = require('./check-reuse.cjs')
const { workspaceProof } = require('./workspace-reuse.cjs')
const { issuedTools, readCheckout } = require('./installed-tools.cjs')
const { aggregateScope } = require('./scope-results.cjs')

function aggregate(
  envelopes,
  identity,
  jobs,
  scopeEvidence,
  artifactRegistry = []
) {
  const blockers = []
  const validIdentity =
    identityKeys.every(
      (k) => typeof identity[k] === 'string' && identity[k].length > 0
    ) &&
    ['base', 'head', 'integration'].every((k) =>
      /^[a-f0-9]{40}$/.test(identity[k])
    )

  if (!validIdentity) {
    blockers.push('Expected execution identity is unavailable')
  }

  const selectedSuites =
    scopeEvidence?.relationshipMap?.executionPlan?.checks?.e2e?.selected ?? []
  const scope = aggregateScope(scopeEvidence, identity, jobs, artifactRegistry)

  blockers.push(...scope.blockers)
  const plan = scopeEvidence?.relationshipMap?.executionPlan?.checks?.e2e

  if (
    selectedSuites.includes('functional') &&
    plan.functionalMode === 'related' &&
    scope.admitted
  ) {
    const reports = Array.isArray(envelopes)
      ? envelopes.filter((e) => e?.producer === 'design')
      : []
    const receipt = reports[0]
    const files = plan.functionalFiles.map((file) => file.slice(4)).sort()
    const exact =
      reports.length === 1 &&
      receipt.version === 1 &&
      receipt.reportValid === true &&
      isSameRunEvidence(receipt.identity, identity) &&
      /^[a-f0-9]{64}$/.test(receipt.reportDigest ?? '') &&
      JSON.stringify(files) === JSON.stringify(receipt.observedFiles) &&
      files.every((file) => {
        const titles = plan.functionalCases
          .filter((c) => c.file === 'e2e/' + file)
          .map((c) => c.project + ' ' + c.title)
          .sort()
        const digest = receipt.passedCases?.[file]

        return titles.length
          ? digest === hash(JSON.stringify(titles))
          : /^[a-f0-9]{64}$/.test(digest ?? '') && digest !== hash('[]')
      })

    if (!exact) {
      blockers.push('Design functional evidence differs from the selected plan')
    }
  }

  const cases = inventory.map((c) => {
    const ownerSuite = c.producer === 'design' ? 'functional' : 'collaboration'

    if (
      !selectedSuites.includes(ownerSuite) ||
      (ownerSuite === 'functional' &&
        plan.functionalMode === 'related' &&
        !plan.functionalFiles?.includes('e2e/' + c.file))
    ) {
      return {
        id: c.id,
        owner: 'apps/asyra-design',
        file: 'apps/asyra-design/e2e/' + c.file,
        title: c.title,
        status: 'not-selected'
      }
    }

    const records = Array.isArray(envelopes)
      ? envelopes.filter((e) => e?.producer === c.producer)
      : []
    const e = records.length === 1 ? records[0] : null
    const expectedIds = inventory
      .filter((i) => i.producer === c.producer)
      .map((i) => i.id)
    const admitted =
      validIdentity &&
      e?.version === 1 &&
      typeof e.reportValid === 'boolean' &&
      /^[a-f0-9]{64}$/.test(e.reportDigest ?? '') &&
      isSameRunEvidence(e.identity, identity) &&
      Array.isArray(e.cases) &&
      JSON.stringify(e.cases.map((o) => o?.id)) === JSON.stringify(expectedIds)
    const observed = admitted ? e.cases.find((o) => o.id === c.id) : null
    let status = 'unverified'

    if (
      observed &&
      Array.isArray(observed.observations) &&
      observed.observations.every((o) => o && Array.isArray(o.results))
    ) {
      status = classify(observed.observations, e.reportValid)
      if (observed.status !== status) {
        blockers.push(c.id + ': contradictory producer status')
      }
    }

    if (!admitted) {
      blockers.push(c.id + ': missing or invalid producer evidence')
    }

    return {
      id: c.id,
      owner: 'apps/asyra-design/src/features/delete-element/index.ts',
      file: 'apps/asyra-design/e2e/' + c.file,
      title: c.title,
      status
    }
  })

  const toolsSkipped =
    scope.admitted && scopeEvidence.relationshipMap.checkToolsRequired === false

  if (jobs.validate !== (toolsSkipped ? 'skipped' : 'success')) {
    blockers.push('validate: prerequisite did not succeed')
  }

  if (
    scope.admitted &&
    jobs.sourceChecks !==
      (sourceChecks(scopeEvidence.relationshipMap.executionPlan).length
        ? 'success'
        : 'skipped')
  ) {
    blockers.push('source-checks: incomplete or unexpected producer matrix')
  }

  if (selectedSuites.length > 0 && jobs.e2e !== 'success') {
    blockers.push('e2e: selected suite workflow did not succeed')
  }

  if (selectedSuites.length === 0 && jobs.e2e !== 'skipped') {
    blockers.push('e2e: unselected producer did not remain skipped')
  }

  const suiteResults = jobs.e2eSuiteResults

  if (
    !suiteResults ||
    JSON.stringify(Object.keys(suiteResults).sort()) !==
      JSON.stringify(e2eSuiteNames.slice().sort())
  ) {
    blockers.push('e2e: suite result set is missing or unexpected')
  } else {
    for (const suite of e2eSuiteNames) {
      const result = suiteResults[suite]

      if (selectedSuites.includes(suite)) {
        if (result !== 'success') {
          blockers.push(`e2e ${suite}: selected suite did not succeed`)
        }
      } else if (
        selectedSuites.length === 0 &&
        jobs.e2e === 'skipped' &&
        (result === '' || result === undefined || result === 'skipped')
      ) {
        continue
      } else if (result !== 'skipped') {
        blockers.push(`e2e ${suite}: unselected suite did not remain skipped`)
      }
    }
  }

  let status = 'passed'

  if (cases.some((c) => c.status === 'failed') || scope.status === 'failed') {
    status = 'failed'
  } else if (
    blockers.length ||
    cases.some((c) => c.status !== 'passed' && c.status !== 'not-selected') ||
    scope.status !== 'passed'
  ) {
    status = 'unverified'
  }

  return {
    version: 1,
    identity,
    status,
    cases,
    workspaceGroups: scope.workspaceGroups,
    jobs: {
      ...(status === 'passed' &&
      scopeEvidence?.relationshipMap?.executionPlan?.cadence === 'change'
        ? {
            contracts: Object.fromEntries(
              Object.entries(
                scopeEvidence.relationshipMap.executionPlan.checks
              ).filter(([key]) =>
                [
                  'dependencyValidation',
                  'turboValidation',
                  'repositoryScripts',
                  'lint',
                  'naming'
                ].includes(key)
              )
            ),
            ...(scopeEvidence.testReview
              ? { testReview: scopeEvidence.testReview }
              : {}),
            toolchain: jobs.toolchain,
            checkoutValidation: jobs.checkoutValidation,
            workspaces: workspaceProof(
              scopeEvidence,
              jobs.workspaceResults ?? [],
              jobs.buildDigest,
              undefined,
              jobs.buildEnvironment
            )
          }
        : {}),
      guards: jobs.guards,
      selectedCheckResults: jobs.selectedCheckResults,
      frameworkDeclarationResult: jobs.frameworkDeclarationResult,
      e2eSuiteResults: jobs.e2eSuiteResults
    },
    selectionValid: scope.admitted,
    producerResults: Object.fromEntries(
      [
        'validate',
        'sourceChecks',
        'workspaceValidation',
        'createAppReadiness',
        'e2e',
        'productionArtifacts',
        'securityAudit',
        'dependencyValidation',
        'turboValidation',
        'designForwarder',
        'collaborationForwarder'
      ].map((name) => [name, jobs[name] ?? 'missing'])
    ),
    blockers,
    acceptedBaselineChanged: false,
    protectedEvidence: false
  }
}

function runtimeIdentity() {
  return Object.fromEntries(
    identityKeys.map((k) => [
      k,
      process.env['CI_RESULT_' + k.toUpperCase()] ?? ''
    ])
  )
}

function repositorySummary(check) {
  const total = check.executedTests.length
  const executed = check.reuse
    ? (check.delta?.executedTests?.length ?? 0)
    : total

  return [
    '| Repository test files executed | ' + executed + ' |',
    '| Repository test files reused | ' + (total - executed) + ' |'
  ]
}

function summary(result) {
  return [
    '## CI - ' + result.status,
    '',
    ...validationSummary(result),
    ...(result.jobs?.checkoutValidation
      ? [
          'Verified installation from run ' +
            result.jobs.checkoutValidation.origin.run +
            '. Source checks ran in the current integration checkout.',
          ''
        ]
      : []),
    '### Selected validation producers',
    '',
    '| Producer | Result |',
    '| --- | --- |',
    ...Object.entries(result.producerResults ?? {}).map(
      ([name, status]) => '| ' + name + ' | ' + status + ' |'
    ),
    ...Object.entries(result.jobs?.selectedCheckResults?.checks ?? {}).map(
      ([name, check]) =>
        '| ' +
        name +
        ' | ' +
        check.status +
        (check.durationMs === undefined
          ? ''
          : ' - ' +
            (check.reuse?.kind ?? 'fresh') +
            ' - ' +
            check.durationMs +
            ' ms') +
        ' |'
    ),
    ...(result.jobs?.workspaces
      ? [
          '| Workspaces executed | ' +
            (result.jobs.workspaces.results.length -
              result.jobs.workspaces.reused.length) +
            ' |',
          '| Workspaces reused | ' + result.jobs.workspaces.reused.length + ' |'
        ]
      : []),
    ...(result.jobs?.selectedCheckResults?.checks?.repositoryScripts
      ?.executedTests
      ? repositorySummary(
          result.jobs.selectedCheckResults.checks.repositoryScripts
        )
      : []),
    ...(result.jobs?.frameworkDeclarationResult
      ? [
          '| Framework declarations | ' +
            result.jobs.frameworkDeclarationResult +
            ' |'
        ]
      : []),
    ...Object.entries(result.jobs?.e2eSuiteResults ?? {}).map(
      ([name, status]) => '| E2E ' + name + ' | ' + (status || 'missing') + ' |'
    ),
    '',
    '### Design evidence',
    '',
    '| Case | Result |',
    '| --- | --- |',
    ...result.cases.map((c) => '| ' + c.id + ' | ' + c.status + ' |'),
    '',
    ...result.blockers.map((b) => '- ' + b),
    ''
  ].join('\n')
}

if (require.main === module) {
  const [command, producer, reportPath] = process.argv.slice(2)

  if (command === 'collect') {
    let report = null

    try {
      if (fs.statSync(reportPath).size <= 32 * 1024 * 1024) {
        report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
      }
    } catch {
      /* Missing producer output remains unverified. */
    }

    const identity = runtimeIdentity()

    identity.integration = execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8'
    }).trim()
    const envelope = collect(report, producer, identity)

    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      'evidence=' + JSON.stringify(envelope) + '\n'
    )
  } else if (command === 'aggregate') {
    const envelopes = ['CI_DESIGN_EVIDENCE', 'CI_COLLABORATION_EVIDENCE'].map(
      (k) => {
        try {
          return JSON.parse(process.env[k] ?? '')
        } catch {
          return null
        }
      }
    )
    let scope = null

    try {
      scope = JSON.parse(
        fs.readFileSync(process.env.CI_SCOPE_EVIDENCE_FILE ?? '', 'utf8')
      )
    } catch {
      /* Missing scope evidence remains unverified. */
    }

    const { workflowCadence } = require('../ci-cadence.mjs')
    let cadence = null

    try {
      cadence = workflowCadence(process.env)
    } catch {
      // Preserve the failed result and job summary for invalid workflow inputs.
    }

    const jobs = {
      cadence,
      validate: process.env.CI_DEPENDENCY_JOB_RESULT,
      sourceChecks: process.env.CI_SOURCE_CHECKS_RESULT,
      buildDigest: process.env.CI_BUILD_DIGEST,
      buildEnvironment: process.env.CI_BUILD_ENVIRONMENT ?? null,
      buildResult: process.env.CI_BUILD_RESULT,
      diffBase: process.env.CI_DIFF_BASE,
      e2e: process.env.CI_E2E_RESULT,
      designSelected: process.env.CI_DESIGN_SELECTED,
      workspaceValidation: process.env.CI_WORKSPACE_VALIDATION_RESULT,
      productionArtifacts: process.env.CI_PRODUCTION_ARTIFACT_RESULT,
      securityAudit: process.env.CI_SECURITY_AUDIT_RESULT,
      dependencyValidation: process.env.CI_DEPENDENCY_VALIDATION_RESULT,
      turboValidation: process.env.CI_TURBO_VALIDATION_RESULT,
      createAppReadiness: process.env.CI_CREATE_APP_READINESS_RESULT,
      designForwarder: process.env.CI_DESIGN_FORWARDER_RESULT,
      collaborationForwarder: process.env.CI_COLLABORATION_FORWARDER_RESULT
    }

    jobs.executionPlan = scope?.relationshipMap?.executionPlan ?? null
    if (scope?.unchanged) {
      throw new Error(
        'Metadata updates require a verified synchronization result'
      )
    }

    checkHistoryDigest(scope, process.env.CI_CHECK_HISTORY)
    const checkout = readCheckout(scope, runtimeIdentity(), process.env)

    if (checkout) {
      const done = (id) =>
        checkout.commands.includes(id) ? 'success' : 'skipped'

      jobs.checkoutValidation = {
        identity: checkout.identity,
        commands: checkout.commands,
        origin: checkout.tools.origin,
        reusedArchives: checkout.tools.archives ?? [],
        history: checkout.history
      }
      jobs.toolchain = checkout.tools
      jobs.securityAudit = done('security-audit')
      jobs.dependencyValidation = done('dependencies')
      jobs.turboValidation = done('build-graph')
      jobs.createAppReadiness = checkout.tools.archives?.length
        ? 'success'
        : 'skipped'
    } else if (scope?.relationshipMap?.executionPlan) {
      jobs.toolchain = issuedTools(scope, process.env, runtimeIdentity())
    }

    if (
      scope?.relationshipMap?.checkToolsRequired ||
      (jobs.executionPlan && sourceChecks(jobs.executionPlan).length)
    ) {
      jobs.guards = readGuardReceipts(
        scope,
        checkout?.guards ?? process.env,
        runtimeIdentity()
      )
      const directory = process.env.CI_CHECK_RESULTS_DIRECTORY
      const id = runtimeIdentity()
      const reports = [...(checkout?.reports ?? [])]

      if (fs.existsSync(directory)) {
        for (const entry of fs.readdirSync(directory)) {
          const owner = sourceChecks(jobs.executionPlan).find(
            (c) => entry === 'source-result-' + c.id
          )
          const folder = path.join(directory, entry)

          if (
            !owner ||
            !fs.lstatSync(folder).isDirectory() ||
            fs.readdirSync(folder).length !== 1
          ) {
            throw new Error('Unexpected source artifact')
          }

          const report = JSON.parse(
            fs.readFileSync(path.join(folder, owner.id + '.json'), 'utf8')
          )

          if (!Object.hasOwn(report.checks, owner.name)) {
            throw new Error('Wrong source artifact owner')
          }

          reports.push(report)
        }
      }

      jobs.selectedCheckResults = collectChecks(scope, id, reports)
      if (checkout) {
        // The physical matrix must be skipped. Attribute both logical checks
        // to the verified step only after collecting their actual receipts.
        jobs.validate = process.env.CI_CHECKOUT_OUTCOME
        jobs.sourceChecks = process.env.CI_CHECKOUT_OUTCOME
      }
    }

    jobs.frameworkDeclarationResult = checkout
      ? 'skipped'
      : process.env.CI_FRAMEWORK_DECLARATION_RESULT
    // A skipped job exposes empty step outputs, never successful ones.
    if (jobs.validate === 'skipped') {
      for (const key of [
        'frameworkDeclarationResult',
        'securityAudit',
        'dependencyValidation',
        'turboValidation',
        'createAppReadiness'
      ]) {
        if (!jobs[key]) {
          jobs[key] = 'skipped'
        }
      }
    }

    jobs.e2eSuiteResults = {
      functional: process.env.CI_E2E_FUNCTIONAL_RESULT,
      collaboration: process.env.CI_E2E_COLLABORATION_RESULT,
      'render-contracts': process.env.CI_E2E_RENDER_CONTRACTS_RESULT
    }
    let workspaceResults = []
    const workspaceResultsDirectory = process.env.CI_WORKSPACE_RESULTS_DIR

    if (workspaceResultsDirectory) {
      try {
        workspaceResults = fs
          .readdirSync(workspaceResultsDirectory)
          .filter((file) => file.endsWith('.json'))
          .sort()
          .map((file) => {
            try {
              return JSON.parse(
                fs.readFileSync(
                  path.join(workspaceResultsDirectory, file),
                  'utf8'
                )
              )
            } catch {
              return null
            }
          })
      } catch {
        /* Missing matrix artifacts remain unverified. */
      }
    }

    jobs.workspaceValidation = process.env.CI_WORKSPACE_VALIDATION_RESULT
    jobs.workspaceResults = workspaceResults
    const { ARTIFACT_APPS } = require('../production-artifact-targets.mjs')
    const result = aggregate(
      envelopes,
      runtimeIdentity(),
      jobs,
      scope,
      ARTIFACT_APPS
    )

    if (result.selectionValid) {
      const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], {
        encoding: 'utf8'
      }).trim()

      result.validation = validationRecord(
        { ...scope, source: { base: jobs.diffBase, tree } },
        result
      )
    }

    const resultPath = path.resolve('tmp/ci-results/workflow-result.json')

    fs.mkdirSync(path.dirname(resultPath), { recursive: true })
    fs.writeFileSync(resultPath, JSON.stringify(result))
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary(result))

    console.log(
      JSON.stringify({ status: result.status, blockers: result.blockers })
    )
    process.exitCode = result.status === 'passed' ? 0 : 1
  } else {
    throw new Error('Expected collect or aggregate')
  }
}

module.exports = { aggregate, collect }
