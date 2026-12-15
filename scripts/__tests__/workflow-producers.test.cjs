/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test')
const { EventEmitter } = require('node:events')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { collect, aggregate } = require('../ci/workflow-results.cjs')
const { ARTIFACT_APPS } = require('../production-artifact-targets.mjs')
const { createHash } = require('node:crypto')
const {
  identity,
  report,
  workspaceEntry,
  makeScope,
  envelopes,
  checkResultsFor,
  workspaceResult,
  assess
} = require('./workflow-fixtures.cjs')

test('all exact Design cases pass only after successful dependencies', () => {
  const r = assess()

  assert.equal(r.status, 'passed', r.blockers.join('; '))
  assert.equal(r.cases.length, 3)
})
test('selected CI scopes require success and unselected scopes must be skipped', () => {
  assert.equal(assess().status, 'passed')
  for (const result of ['failure', 'cancelled', 'skipped', '']) {
    assert.equal(
      assess(envelopes(), { workspaceValidation: result }).status,
      result === 'failure' ? 'failed' : 'unverified'
    )
  }

  assert.equal(
    assess(envelopes(), { workspaceResults: [] }).status,
    'unverified'
  )
})
test('a documented owner with no affected workspace requires the app job to stay skipped', () => {
  const documentationScope = makeScope({ workspaceMatrix: [], e2eSuites: [] })

  assert.equal(
    assess(
      envelopes(),
      {
        workspaceValidation: 'skipped',
        workspaceResults: [],
        e2e: 'skipped',
        designSelected: 'false'
      },
      documentationScope
    ).status,
    'passed'
  )
  assert.equal(
    assess(
      envelopes(),
      {
        workspaceValidation: 'success',
        designSelected: 'false',
        e2e: 'skipped'
      },
      documentationScope
    ).status,
    'unverified'
  )
})
test('Framework development validates consumers without a publication readiness job', () => {
  const frameworkScope = makeScope({
    e2eSuites: [],
    workspaceMatrix: [
      workspaceEntry('@asyra/core', 'packages/core'),
      workspaceEntry('@asyra/asyra-fieldscope', 'apps/asyra-fieldscope')
    ]
  })

  assert.equal(
    assess(envelopes(), { frameworkRelease: undefined }, frameworkScope).status,
    'passed'
  )
  assert.equal(
    assess(envelopes(), { workspaceValidation: 'failure' }, frameworkScope)
      .status,
    'failed'
  )
})

test('non-workspace release owners require their actual workflow gates', () => {
  const createAppScope = makeScope({
    workspaceMatrix: [],
    e2eSuites: [],
    createAppPackages: ['create-app/asyra-design']
  })

  assert.equal(
    assess(
      envelopes(),
      {
        designSelected: 'false',
        e2e: 'skipped',
        workspaceValidation: 'skipped',
        createAppReadiness: 'success'
      },
      createAppScope
    ).status,
    'passed'
  )
  assert.equal(
    assess(
      envelopes(),
      {
        designSelected: 'false',
        e2e: 'skipped',
        workspaceValidation: 'skipped'
      },
      createAppScope
    ).status,
    'unverified'
  )
})

test('Changesets and root documentation require their selected source checks', () => {
  const sharedScope = makeScope({ workspaceMatrix: [], e2eSuites: [] })
  const sharedJobs = {
    executionPlan: sharedScope.executionPlan,
    selectedCheckResults: checkResultsFor(sharedScope),
    frameworkDeclarationResult: 'skipped',
    e2eSuiteResults: {
      collaboration: 'skipped',
      functional: 'skipped',
      'render-contracts': 'skipped'
    },
    designSelected: 'false',
    e2e: 'skipped',
    workspaceValidation: 'skipped',
    workspaceResults: []
  }

  assert.equal(assess(envelopes(), sharedJobs, sharedScope).status, 'passed')
  assert.equal(
    assess(envelopes(), { ...sharedJobs, validate: 'skipped' }, sharedScope)
      .status,
    'unverified'
  )
  const root = path.resolve(__dirname, '../..')
  const main = fs.readFileSync(
    path.join(root, '.github/workflows/main.yml'),
    'utf8'
  )

  assert.match(
    main,
    /node scripts\/validation-checks\.mjs --check "\$CHECK_ID"/
  )
})

test('formal path owners reach their selected gates through the final aggregate', async () => {
  const {
    classifyChanges,
    readCreateAppManifests,
    readWorkspaceManifests,
    workflowScheduling
  } = await import('../ci-scope.mjs')
  const root = path.resolve(__dirname, '../..')
  const manifests = readWorkspaceManifests(root)
  const createAppManifests = readCreateAppManifests(root)

  const jobsFor = (scope, missingSelectedGate = false) => {
    const scheduled = workflowScheduling(scope)
    const buildDigest = scheduled.workspaceBuilds.length
      ? 'd'.repeat(64)
      : undefined
    const shared = scheduled.checkInstall !== 'none'
    const selected = scope.relationshipMap.workspaceMatrix
    const plan = scope.relationshipMap.executionPlan
    const selectedE2E = plan.checks.e2e.selected
    const designSelected = scope.relationshipMap.designE2ERequired

    return Object.fromEntries([
      [
        'productionArtifacts',
        plan.checks.productionArtifacts.apps.length ? 'success' : 'skipped'
      ],
      ...['securityAudit', 'dependencyValidation', 'turboValidation'].map(
        (name) => [
          name,
          plan.checks[name].mode === 'not-selected' ? 'skipped' : 'success'
        ]
      ),
      ['cadence', plan.cadence],
      ['validate', shared ? 'success' : 'skipped'],
      ['sourceChecks', scheduled.sourceChecks.length ? 'success' : 'skipped'],
      ['buildDigest', buildDigest],
      ['buildResult', buildDigest ? 'success' : 'skipped'],
      ['e2e', selectedE2E.length ? 'success' : 'skipped'],
      ['designSelected', designSelected ? 'true' : 'false'],
      ['executionPlan', plan],
      [
        'selectedCheckResults',
        shared || scheduled.sourceChecks.length ? checkResultsFor(scope) : null
      ],
      [
        'frameworkDeclarationResult',
        plan.checks.frameworkDeclarations.mode === 'full'
          ? 'success'
          : 'skipped'
      ],
      [
        'e2eSuiteResults',
        Object.fromEntries(
          ['collaboration', 'functional', 'render-contracts'].map((suite) => [
            suite,
            selectedE2E.includes(suite) ? 'success' : 'skipped'
          ])
        )
      ],
      ['workspaceValidation', selected.length ? 'success' : 'skipped'],
      [
        'workspaceResults',
        selected.map((entry) => workspaceResult(entry, scope, { buildDigest }))
      ],
      [
        'createAppReadiness',
        scope.createAppPackages.length > 0 && !missingSelectedGate
          ? 'success'
          : 'skipped'
      ],
      ['designForwarder', 'success'],
      ['collaborationForwarder', 'success']
    ])
  }

  const paths = [
    '.gitignore',
    'domain-knowledge/components.button.md',
    'sdk/fieldscope/src/domain/crop-models.ts',
    '.changeset/example.md',
    '.github/dependabot.yml',
    '.github/pull_request_template.md',
    'README.md',
    'create-app/asyra-design/package.json',
    'scripts/release-package-artifacts.js',
    'turbo.base.json',
    'docs/ai/apps/asyra-fieldscope/PLANS.md',
    'docs/public/index.md'
  ]
  const scenarios = [
    ...paths.map((file) => ({ changes: [file], cadence: 'change' })),
    ...['daily', 'weekly', 'release', 'full'].map((cadence) => ({
      changes: [],
      cadence
    }))
  ]

  for (const { changes, cadence } of scenarios) {
    const label = changes[0] ?? cadence
    const scope = {
      version: 2,
      identity,
      ...classifyChanges(
        changes,
        manifests,
        manifests,
        createAppManifests,
        createAppManifests,
        undefined,
        undefined,
        { cadence }
      )
    }

    assert.deepEqual(scope.unknownPaths, [], label)
    const records = envelopes()
    const files = scope.executionPlan.checks.e2e.functionalFiles

    if (files.length) {
      const actual = report([0])
      const suite = actual.suites[0].suites[0]

      suite.specs = files.map((file) => ({ ...suite.specs[0], file }))
      records[0] = collect(actual, 'design', identity)
    }

    const result = aggregate(
      records,
      identity,
      jobsFor(scope),
      scope,
      ARTIFACT_APPS
    )

    assert.equal(
      result.status,
      'passed',
      `${label}: ${result.blockers.join('; ')}`
    )
    assert.equal(
      result.producerResults.validate,
      scope.relationshipMap.checkToolsRequired ? 'success' : 'skipped',
      label
    )
    const expected = jobsFor(scope)

    if (expected.buildDigest) {
      for (const override of [
        { buildDigest: undefined },
        { buildResult: 'skipped' },
        { buildResult: 'failure' },
        { buildDigest: 'e'.repeat(64) }
      ]) {
        assert.notEqual(
          aggregate(
            records,
            identity,
            { ...expected, ...override },
            scope,
            ARTIFACT_APPS
          ).status,
          'passed',
          label
        )
      }

      delete expected.workspaceResults[0].buildDigest
      assert.notEqual(
        aggregate(records, identity, expected, scope, ARTIFACT_APPS).status,
        'passed',
        label
      )
    }

    if (cadence !== 'change') {
      const jobs = { ...jobsFor(scope), cadence: 'change' }

      assert.notEqual(
        aggregate(records, identity, jobs, scope, ARTIFACT_APPS).status,
        'passed'
      )
    }

    for (const invalid of [
      { buildTask: 'build:knowledge' },
      { dependencies: ['@asyra/ai-agent-runtime'] },
      { testTask: 'test:ci' }
    ]) {
      const forged = structuredClone(scope)

      Object.assign(
        forged.relationshipMap.workspaceGraph.find(
          ({ contentOnly }) => contentOnly
        ),
        invalid
      )
      forged.relationshipMapDigest = createHash('sha256')
        .update(JSON.stringify(forged.relationshipMap))
        .digest('hex')
      assert.notEqual(
        aggregate(envelopes(), identity, jobsFor(scope), forged, ARTIFACT_APPS)
          .status,
        'passed'
      )
    }

    const selection =
      scope.relationshipMap.executionPlan.checks.repositoryScripts

    if (selection.mode === 'files') {
      for (const executedTests of [
        undefined,
        selection.tests.slice(1),
        [...selection.tests, 'unregistered.test.mjs']
      ]) {
        const incomplete = jobsFor(scope)

        incomplete.selectedCheckResults.checks.repositoryScripts.executedTests =
          executedTests
        assert.notEqual(
          aggregate(envelopes(), identity, incomplete, scope, ARTIFACT_APPS)
            .status,
          'passed',
          label + ' mismatched script receipt'
        )
      }
    }

    if (
      scope.relationshipMap.executionPlan.checks.frameworkDeclarations.mode ===
      'full'
    ) {
      const missingDeclarations = jobsFor(scope)

      missingDeclarations.frameworkDeclarationResult = 'skipped'
      assert.notEqual(
        aggregate(
          envelopes(),
          identity,
          missingDeclarations,
          scope,
          ARTIFACT_APPS
        ).status,
        'passed',
        label + ' missing declarations'
      )
    }

    assert.equal(
      result.producerResults.workspaceValidation,
      scope.workspaceMatrix.length > 0 ? 'success' : 'skipped',
      label
    )
    if (scope.createAppPackages.length > 0) {
      assert.equal(
        aggregate(
          envelopes(),
          identity,
          jobsFor(scope, true),
          scope,
          ARTIFACT_APPS
        ).status,
        'unverified',
        label + ' missing selected owner gate'
      )
    }
  }
})

test('selected lint cannot pass without at least one executed-file result', () => {
  const scope = makeScope()
  const emptyResult = checkResultsFor(scope)

  emptyResult.checks.lint.executedFiles = []
  assert.notEqual(
    assess(envelopes(), { selectedCheckResults: emptyResult }, scope).status,
    'passed'
  )
  assert.notEqual(
    assess(envelopes(), { selectedCheckResults: null }, scope).status,
    'passed'
  )
})

test('matching receipts cannot authorize skipped graph work or duplicate the naming owner', () => {
  for (const file of [
    'workspace-graph',
    'brand-neutral-code',
    'unregistered'
  ]) {
    const scope = makeScope()

    scope.executionPlan.checks.repositoryScripts.tests = [
      'scripts/__tests__/' + file + '.test.mjs'
    ]
    scope.relationshipMapDigest = createHash('sha256')
      .update(JSON.stringify(scope.relationshipMap))
      .digest('hex')
    assert.notEqual(assess(envelopes(), {}, scope).status, 'passed', file)
  }
})

test('root lint producer evidence survives aggregation and rejects execution failure', async () => {
  const { executeCheck, runFullLint } = await import('../run-ci-checks.mjs')
  const scope = makeScope()
  const plan = scope.relationshipMap.executionPlan
  const calls = []
  const runners = {
    identity,
    relationshipMapDigest: scope.relationshipMapDigest,

    lint: () =>
      runFullLint((command, args, options) => {
        calls.push([command, args])
        assert.equal(options.stdio, 'inherit')
        const child = new EventEmitter()

        process.nextTick(() => child.emit('close', 0, null))

        return child
      }),

    repositoryScripts: () => checkResultsFor(scope).checks.repositoryScripts,

    naming: () => checkResultsFor(scope).checks.naming
  }
  const results = checkResultsFor(scope)

  results.checks.lint = (await executeCheck(plan, 'lint', runners)).checks.lint

  assert.deepEqual(calls, [['yarn', ['lint']]])
  assert.deepEqual(results.checks.lint.executedFiles, ['.'])
  assert.equal(
    assess(envelopes(), { selectedCheckResults: results }, scope).status,
    'passed'
  )

  const workspaceResults = scope.relationshipMap.workspaceMatrix.map((entry) =>
    workspaceResult(entry, scope)
  )

  workspaceResults[0].status = 'failed'
  workspaceResults[0].testStatus = 'failure'
  const upstreamFailure = assess(
    envelopes(),
    {
      selectedCheckResults: results,
      workspaceValidation: 'failure',
      workspaceResults
    },
    scope
  )

  assert.equal(upstreamFailure.status, 'failed')
  assert.ok(
    upstreamFailure.blockers.some((blocker) =>
      blocker.startsWith('workspace-validation:')
    )
  )
  assert.ok(
    upstreamFailure.blockers.every(
      (blocker) => !blocker.startsWith('selected-checks:')
    )
  )

  const failed = checkResultsFor(scope)

  failed.checks.lint = (
    await executeCheck(plan, 'lint', {
      ...runners,

      lint: () =>
        runFullLint(() => {
          const child = new EventEmitter()

          process.nextTick(() => child.emit('close', 1, null))

          return child
        })
    })
  ).checks.lint

  assert.equal(failed.checks.lint.status, 'failed')
  assert.equal(failed.checks.lint.executedFiles, undefined)
  for (const failure of [
    ['close', null, 'SIGTERM'],
    ['error', new Error('missing executable')]
  ]) {
    await assert.rejects(
      runFullLint(() => {
        const child = new EventEmitter()

        process.nextTick(() => child.emit(...failure))

        return child
      })
    )
  }

  assert.notEqual(
    assess(envelopes(), { selectedCheckResults: failed }, scope).status,
    'passed'
  )
})

test('workflow wires non-workspace owners to their concrete readiness producers', () => {
  const root = path.resolve(__dirname, '../..')
  const main = fs.readFileSync(
    path.join(root, '.github/workflows/main.yml'),
    'utf8'
  )

  assert.match(
    main,
    /create_app_packages: \$\{\{ steps\.scope\.outputs\.create_app_packages \}\}/
  )
  assert.match(
    main,
    /create_app_result: \$\{\{ steps\.create_app\.outcome \}\}/
  )
  assert.match(main, /id: create_app/)
  assert.match(main, /needs\.scope\.outputs\.create_app_packages != ''/)
  assert.match(main, /npm pack --dry-run --json/)
  assert.match(
    main,
    /CI_CREATE_APP_READINESS_RESULT: \$\{\{ needs\.dependency-validation\.outputs\.create_app_result \}\}/
  )
  assert.match(main, /^ {2}dependency-validation:/m)
  assert.match(main, /^ {2}validate:/m)
  assert.match(
    main,
    /validate:\s*\n\s*needs:\s*(?:\[\s*)?scope,\s*dependency-validation,\s*source-checks,\s*workspace-validation,\s*workspace-builds,\s*fieldscope-profile-heavy,\s*fieldscope-profile-source,\s*fieldscope-profile-remaining,\s*production-artifacts,\s*production-artifact-tests,\s*bim-browser,\s*bim-landmarks,\s*bim-performance,\s*design-e2e,\s*e2e-tests,\s*collaboration-e2e-tests(?:\s*\])?/
  )
  assert.match(
    main,
    /matrix:\s*\n\s*workspace: \$\{\{ fromJson\(needs\.scope\.outputs\.workspace_matrix\) \}\}/
  )
  assert.match(main, /actions\/upload-artifact@/)
  assert.match(main, /actions\/download-artifact@/)
  for (const removedJob of ['framework', 'design', 'sim', 'website', 'tools']) {
    assert.doesNotMatch(main, new RegExp(`^  ${removedJob}:`, 'm'))
  }
})
test('missing, unknown, duplicate, or future-attempt scope evidence cannot pass', () => {
  const evidence = makeScope()
  const jobs = {
    workspaceValidation: 'success',
    workspaceResults: evidence.workspaceMatrix.map((entry) =>
      workspaceResult(entry, evidence)
    )
  }

  assert.equal(
    aggregate(
      envelopes(),
      identity,
      {
        cadence: 'change',
        validate: 'success',
        e2e: 'success',
        designSelected: 'true',
        productionArtifacts: 'skipped',
        securityAudit: 'skipped',
        dependencyValidation: 'skipped',
        turboValidation: 'skipped',
        createAppReadiness: 'skipped',
        designForwarder: 'success',
        collaborationForwarder: 'success',
        ...jobs
      },
      null
    ).status,
    'unverified'
  )
  assert.equal(
    assess(envelopes(), jobs, makeScope({ unknownPaths: ['unmapped'] })).status,
    'unverified'
  )
  const duplicateEntry = structuredClone(evidence.workspaceMatrix[0])
  const duplicateScope = makeScope({
    workspaceMatrix: [...evidence.workspaceMatrix, duplicateEntry]
  })

  assert.equal(assess(envelopes(), jobs, duplicateScope).status, 'unverified')
  const staleScope = makeScope({
    identity: { ...identity, attempt: '2' }
  })

  assert.equal(assess(envelopes(), jobs, staleScope).status, 'unverified')
})
