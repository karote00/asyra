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
    const folder = 'checks/source-result-' + current.attempt + '-' + id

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
})
