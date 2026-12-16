/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')
const yaml = require('js-yaml')
const {
  identity,
  makeScope,
  checkResultsFor,
  workspaceResult
} = require('./workflow-fixtures.cjs')

test('the workflow CLI needs only the integrated source and successful product jobs', (t) => {
  const repository = path.resolve(__dirname, '../..')
  const parent = path.join(repository, 'tmp/ci-browser-results')

  fs.mkdirSync(parent, { recursive: true })
  const cwd = fs.mkdtempSync(path.join(parent, 'aggregate-'))

  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
  const runner = path.join(repository, 'scripts/ci/workflow-results.cjs')

  const git = (ref) =>
    execFileSync('git', ['rev-parse', ref], { cwd, encoding: 'utf8' }).trim()

  const current = { ...identity, integration: git('HEAD') }
  const scope = makeScope({ identity: current, e2eSuites: [] })

  const save = (name, value) => {
    const file = path.join(cwd, name)

    fs.writeFileSync(file, JSON.stringify(value))

    return file
  }

  const directory = path.join(cwd, 'results')

  fs.mkdirSync(directory)
  save(
    'results/workspace.json',
    workspaceResult(scope.workspaceMatrix[0], scope)
  )
  const checks = path.join(cwd, 'checks')
  const all = checkResultsFor(scope)

  for (const {
    name,
    id
  } of require('../ci/ci-script-selection.cjs').sourceChecks(
    scope.relationshipMap.executionPlan
  )) {
    const folder = 'checks/source-result-' + id

    fs.mkdirSync(path.join(cwd, folder), { recursive: true })
    save(folder + '/' + id + '.json', {
      ...all,
      checks: { [name]: { ...all.checks[name], durationMs: 10 } }
    })
  }

  const env = {
    PATH: process.env.PATH,
    GITHUB_EVENT_NAME: 'pull_request',
    CI_CADENCE: 'change',
    GITHUB_STEP_SUMMARY: path.join(cwd, 'summary.md'),
    ...Object.fromEntries(
      Object.entries(current).map(([k, v]) => [
        'CI_RESULT_' + k.toUpperCase(),
        v
      ])
    ),
    CI_SCOPE_EVIDENCE_FILE: save('scope.json', scope),
    CI_CHECK_RESULTS_DIRECTORY: checks,
    CI_SOURCE_CHECKS_RESULT: 'success',
    CI_WORKSPACE_RESULTS_DIR: directory,
    CI_DEPENDENCY_JOB_RESULT: 'success',
    CI_WORKSPACE_VALIDATION_RESULT: 'success',
    CI_E2E_RESULT: 'skipped',
    CI_DESIGN_SELECTED: 'false',
    CI_DIFF_BASE: current.base,
    CI_PULL_REQUEST: '14',
    CI_PRODUCTION_ARTIFACT_RESULT: 'skipped',
    CI_FRAMEWORK_DECLARATION_RESULT:
      scope.relationshipMap.executionPlan.checks.frameworkDeclarations.mode ===
      'full'
        ? 'success'
        : 'skipped',
    CI_CREATE_APP_READINESS_RESULT: 'skipped',
    CI_DESIGN_FORWARDER_RESULT: 'success',
    CI_COLLABORATION_FORWARDER_RESULT: 'success',
    CI_SECURITY_AUDIT_RESULT: 'skipped',
    CI_DEPENDENCY_VALIDATION_RESULT: 'skipped',
    CI_TURBO_VALIDATION_RESULT: 'skipped',
    CI_E2E_FUNCTIONAL_RESULT: 'skipped',
    CI_E2E_RENDER_CONTRACTS_RESULT: 'skipped',
    CI_E2E_COLLABORATION_RESULT: 'skipped'
  }

  const workflow = yaml.load(
    fs.readFileSync(path.join(repository, '.github/workflows/main.yml'), 'utf8')
  )
  const step = workflow.jobs.validate.steps.find(
    (s) => s.run === 'node scripts/ci/workflow-results.cjs aggregate'
  )

  for (const key of Object.keys(env).filter((k) => k.startsWith('CI_'))) {
    assert.ok(Object.hasOwn({ ...workflow.env, ...step.env }, key), key)
  }

  const run = (overrides) =>
    spawnSync(process.execPath, [runner, 'aggregate'], {
      env: { ...env, ...overrides },
      cwd,
      encoding: 'utf8'
    })

  const accepted = run({})

  assert.equal(accepted.status, 0, accepted.stderr + accepted.stdout)

  const result = () =>
    JSON.parse(
      fs.readFileSync(
        path.join(cwd, 'tmp/ci-results/workflow-result.json'),
        'utf8'
      )
    )

  assert.equal(result().validation.tree, git('HEAD^{tree}'))
  assert.equal(result().status, 'passed')
  const { verifiedArtifacts } = require('../ci/main-integration.mjs')

  assert.deepEqual(
    verifiedArtifacts(result(), {
      ...current,
      tree: git('HEAD^{tree}'),
      number: 14
    }),
    scope.executionPlan.checks.productionArtifacts
  )

  assert.doesNotMatch(
    fs.readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'),
    /Inspector|currentFlows|missing/
  )
  fs.mkdirSync(path.join(cwd, 'flows'))
  fs.writeFileSync(path.join(cwd, 'flows/obsolete.flow.json'), '{')
  assert.equal(run({}).status, 0)
  for (const missing of [
    { GITHUB_EVENT_NAME: 'schedule', CI_CADENCE: 'weekly' },
    { CI_CADENCE: '' },
    { CI_DESIGN_SELECTED: 'true' },
    { CI_SECURITY_AUDIT_RESULT: 'failure' },
    { CI_WORKSPACE_RESULTS_DIR: 'absent' },
    { CI_E2E_COLLABORATION_RESULT: 'success' }
  ]) {
    assert.equal(run(missing).status, 1)
    assert.notEqual(result().status, 'passed')
  }

  // Exercise the real artifact reader as it receives independent jobs. A
  // previously green root result alone cannot certify a changed file.
  const { digestSelection } = require('../ci/validation-parity.cjs')
  const { runtime } = require('../ci/check-reuse.cjs')
  const { planRevision } = require('../ci/revision-impact.cjs')
  const environment = runtime({ ImageVersion: 'fixture', ImageOS: 'ubuntu' })
  const changed = 'scripts/__tests__/workflow-cli.test.cjs'
  const history = planRevision(scope, {
    environment,
    identity: { ...current, head: 'f'.repeat(40), run: '122' },
    changes: [changed],
    selection: { lint: digestSelection(scope.executionPlan.checks.lint) },
    checks: { lint: { ...all.checks.lint, environment } }
  })

  assert.equal(run({ CI_RESULT_ATTEMPT: '2' }).status, 0)
  assert.equal(result().identity.attempt, '2')
  assert.notEqual(
    run({ CI_RESULT_ATTEMPT: '2', CI_SOURCE_CHECKS_RESULT: 'failure' }).status,
    0
  )
  const proof = { CI_CHECK_HISTORY: digestSelection(history) }
  const lint = {
    ...all.checks.lint,
    durationMs: 12,
    environment,
    reuse: { kind: 'incremental', files: [changed], from: history.identity },
    delta: { status: 'passed', executedFiles: [changed], excludedFiles: [] }
  }

  const saveLint = (value) =>
    save('checks/source-result-lint/lint.json', {
      ...all,
      checks: { lint: value }
    })

  save('scope.json', { ...scope, checkHistory: history })
  saveLint(lint)
  const incremental = run(proof)

  assert.equal(incremental.status, 0, incremental.stderr)
  assert.deepEqual(
    result().jobs.selectedCheckResults.checks.lint.delta,
    lint.delta
  )
  for (const patch of [
    { delta: undefined },
    { delta: { ...lint.delta, executedFiles: ['other.ts'] } },
    { reuse: { ...lint.reuse, from: { ...history.identity, attempt: '2' } } },
    { environment: 'changed-image' },
    { durationMs: -1 }
  ]) {
    saveLint({ ...lint, ...patch })
    assert.notEqual(run(proof).status, 0)
  }

  saveLint(lint)
  assert.notEqual(
    run({ ...proof, CI_SOURCE_CHECKS_RESULT: 'skipped' }).status,
    0
  )
  save('scope.json', {
    ...scope,
    checkHistory: { ...history, changes: ['eslint.config.js'] }
  })
  assert.notEqual(run(proof).status, 0)

  // A test-only update must reconcile inherited work with the actual jobs.
  const { workspaceProof } = require('../ci/workspace-reuse.cjs')
  const [owner] = scope.workspaceMatrix
  const prior = workspaceProof(
    { ...scope, identity: history.identity },
    [{ ...workspaceResult(owner, scope), environment }],
    null,
    environment
  )
  const update = planRevision(scope, {
    ...history,
    environment,
    workspaces: prior,
    selection: {
      ...history.selection,
      naming: digestSelection(scope.executionPlan.checks.naming),
      [owner.directory]: digestSelection(owner)
    },
    checks: { ...history.checks, naming: { ...all.checks.naming, environment } }
  })

  const saveNaming = (patch = {}) =>
    save('checks/source-result-naming/naming.json', {
      ...all,
      checks: {
        naming: {
          ...all.checks.naming,
          environment,
          durationMs: 9,
          reuse: lint.reuse,
          delta: lint.delta,
          ...patch
        }
      }
    })

  save('scope.json', { ...scope, checkHistory: update })
  saveNaming()
  const inherited = {
    CI_CHECK_HISTORY: digestSelection(update),
    CI_WORKSPACE_RESULTS_DIR: '',
    CI_WORKSPACE_VALIDATION_RESULT: 'skipped'
  }
  const passed = run(inherited)

  assert.equal(passed.status, 0, passed.stdout + passed.stderr)
  assert.deepEqual(result().jobs.workspaces.reused, [owner.name])
  assert.equal(result().jobs.workspaces.results[0].origin, history.identity.run)
  assert.deepEqual(
    result().jobs.selectedCheckResults.checks.naming.delta,
    lint.delta
  )
  for (const patch of [
    { CI_WORKSPACE_RESULTS_DIR: directory },
    { CI_WORKSPACE_VALIDATION_RESULT: 'success' },
    { CI_CHECK_HISTORY: proof.CI_CHECK_HISTORY }
  ]) {
    assert.notEqual(run({ ...inherited, ...patch }).status, 0)
  }

  for (const delta of [
    undefined,
    { ...lint.delta, executedFiles: [] },
    { ...lint.delta, executedFiles: [changed, 'other.ts'] },
    {
      ...lint.delta,
      status: 'not-selected',
      reason: 'no-applicable-files',
      executedFiles: [],
      excludedFiles: [changed]
    }
  ]) {
    saveNaming({ delta })
    assert.notEqual(run(inherited).status, 0)
  }

  // A verified single checkout can replace the physical jobs only when it
  // delivers the same per-command receipts, including the current audit.
  const { runCheckout } = require('../ci/checkout-validation.mjs')
  const { securityAudit, repositoryScripts } = scope.executionPlan.checks

  securityAudit.mode = 'full'
  repositoryScripts.tests.push(changed)
  scope.relationshipMapDigest = digestSelection(scope.relationshipMap)
  const currentChecks = checkResultsFor(scope)
  const installation = {
    origin: history.identity,
    environment,
    inputs: '6'.repeat(64),
    digest: '8'.repeat(64),
    install: { mode: 'project' }
  }
  const { classifyChanges, readWorkspaceManifests } = require('../ci-scope.mjs')
  const manifests = readWorkspaceManifests(repository)
  const deltaPlan = classifyChanges(
    [changed],
    manifests,
    manifests
  ).relationshipMap

  scope.testReview = {
    environment: environment,
    identity: current,
    relationshipMapDigest: scope.relationshipMapDigest,
    files: [changed]
  }
  const withTools = planRevision(
    scope,
    {
      modified: [changed],
      ...update,
      tools: installation,
      selection: {
        ...update.selection,
        repositoryScripts: digestSelection(repositoryScripts)
      },
      checks: {
        ...update.checks,
        repositoryScripts: {
          ...currentChecks.checks.repositoryScripts,
          environment
        }
      }
    },
    undefined,
    deltaPlan
  )
  const { selectInstallation } = require('../ci/installed-tools.cjs')

  const admitInstallation = () =>
    selectInstallation(
      withTools,
      scope.identity,
      environment,
      () => installation.inputs
    )

  withTools.installation = admitInstallation()
  const shared = { ...scope, checkHistory: withTools }
  const commands = []
  const checkoutValidation = runCheckout(shared, installation.digest, (id) => {
    commands.push(id)
    if (id === 'security-audit') {
      return
    }

    const name = id === 'repository-tests' ? 'repositoryScripts' : id

    return {
      ...currentChecks,
      checks: {
        [name]: {
          ...currentChecks.checks[name],
          environment,
          durationMs: 5,
          reuse: lint.reuse,
          delta:
            name === 'repositoryScripts'
              ? { status: 'passed', executedTests: [changed] }
              : lint.delta
        }
      }
    }
  })

  assert.deepEqual(commands, [
    'security-audit',
    'lint',
    'naming',
    'repository-tests'
  ])

  const observe = (record, patch = {}) => {
    save('scope.json', { ...shared, checkoutValidation: record })

    return run({
      ...inherited,
      CI_CHECK_HISTORY: digestSelection(withTools),
      CI_CHECKOUT_VALIDATION: digestSelection(record),
      CI_CHECKOUT_OUTCOME: 'success',
      CI_SCOPE_RESULT: 'success',
      CI_DEPENDENCY_JOB_RESULT: 'skipped',
      CI_SOURCE_CHECKS_RESULT: 'skipped',
      CI_CHECK_RESULTS_DIRECTORY: '',
      CI_SECURITY_AUDIT_RESULT: '',
      CI_FRAMEWORK_DECLARATION_RESULT: '',
      CI_DEPENDENCY_VALIDATION_RESULT: '',
      CI_TURBO_VALIDATION_RESULT: '',
      CI_CREATE_APP_READINESS_RESULT: '',
      ...patch
    })
  }

  const acceptedCheckout = observe(checkoutValidation)

  assert.equal(
    acceptedCheckout.status,
    0,
    acceptedCheckout.stderr + acceptedCheckout.stdout
  )
  assert.deepEqual(result().jobs.toolchain, installation)
  assert.deepEqual(result().jobs.checkoutValidation.commands, commands)
  assert.equal(result().producerResults.securityAudit, 'success')
  assert.notEqual(
    observe(checkoutValidation, { CI_CHECK_RESULTS_DIRECTORY: checks }).status,
    0
  )
  const tampered = structuredClone(checkoutValidation)

  tampered.reports[2].checks.repositoryScripts.delta.executedTests = []
  assert.notEqual(observe(tampered).status, 0)
  assert.notEqual(
    observe({ ...checkoutValidation, commands: commands.slice(1) }).status,
    0
  )

  // Prove the original create-app coverage without a second pack command.
  const packages = ['create-app/asyra-design']

  shared.createAppPackages = packages
  shared.relationshipMap.createAppPackages = packages
  shared.relationshipMapDigest = digestSelection(shared.relationshipMap)
  withTools.tools = { ...installation, archives: packages }
  shared.testReview = {
    ...shared.testReview,
    relationshipMapDigest: shared.relationshipMapDigest
  }
  withTools.impact = planRevision(
    shared,
    withTools,
    undefined,
    deltaPlan
  ).impact
  withTools.installation = admitInstallation()
  const retained = runCheckout(shared, installation.digest, (id) => {
    assert.ok(commands.includes(id), id)
    const index = commands.indexOf(id) - 1

    if (index < 0) {
      return
    }

    return {
      ...checkoutValidation.reports[index],
      relationshipMapDigest: shared.relationshipMapDigest
    }
  })
  const reused = observe(retained)

  assert.equal(reused.status, 0, reused.stderr + reused.stdout)
  assert.deepEqual(result().jobs.checkoutValidation.reusedArchives, packages)
  assert.deepEqual(result().jobs.checkoutValidation.origin, history.identity)
  assert.equal(result().producerResults.createAppReadiness, 'success')
  for (const patch of [
    { CI_CREATE_APP_READINESS_RESULT: 'success' },
    { CI_SECURITY_AUDIT_RESULT: 'success' },
    { CI_TOOL_DIGEST: installation.digest },
    { CI_SOURCE_CHECKS_RESULT: 'failure' }
  ]) {
    assert.notEqual(observe(retained, patch).status, 0)
  }

  withTools.tools = {
    ...installation,
    archives: ['create-app/asyra-whiteboard']
  }
  assert.equal(
    runCheckout(shared, installation.digest, () =>
      assert.fail('Invalid archive admission')
    ),
    undefined
  )
  assert.notEqual(observe(retained).status, 0)
})
