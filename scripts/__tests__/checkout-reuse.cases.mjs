import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import yaml from 'js-yaml'
import { classifyChanges, readWorkspaceManifests } from '../ci-scope.mjs'
import { digestSelection } from '../ci/validation-parity.cjs'
import { identity, checkResultsFor } from './workflow-fixtures.cjs'

const leaf = 'scripts/__tests__/workflow-cli.test.cjs'
const previous = { ...identity, run: '122', head: 'e'.repeat(40) }
const image = '1'.repeat(64)
const inputs = '2'.repeat(64)
const archive = '3'.repeat(64)

function fixture() {
  const w = readWorkspaceManifests(process.cwd())
  const scope = {
    ...classifyChanges(
      [leaf, 'scripts/ci-scope.mjs', 'eslint.config.js', 'yarn.lock'],
      w,
      w
    ),
    identity,
    version: 2
  }
  const checks = checkResultsFor(scope).checks

  for (const value of Object.values(checks)) {
    value.environment = image
  }

  scope.checkHistory = {
    identity: previous,
    environment: image,
    changes: [leaf],
    checks,
    selection: Object.fromEntries(
      Object.entries(scope.executionPlan.checks).map(([k, v]) => [
        k,
        digestSelection(v)
      ])
    ),
    tools: {
      origin: previous,
      environment: image,
      inputs,
      digest: archive,
      install: { mode: 'project' }
    }
  }

  return scope
}

test('10. Cross-push reuse - installation inputs and archive bytes must match before extraction', async () => {
  const { installationKey, reusableTools, restoreTools } =
    await import('../ci/installed-tools.cjs')
  const scope = fixture()
  const history = scope.checkHistory
  const { issuedTools, admittedTools } =
    await import('../ci/installed-tools.cjs')
  const outputs = {
    CI_TOOL_DIGEST: archive,
    CI_TOOL_INPUTS: inputs,
    CI_TOOL_ENVIRONMENT: image,
    CI_TOOL_ATTEMPT: previous.attempt,
    CI_DEPENDENCY_JOB_RESULT: 'success',
    CI_SOURCE_CHECKS_RESULT: 'success'
  }

  const issue = (patch = {}) =>
    issuedTools(
      { ...scope, identity: previous },
      { ...outputs, ...patch },
      previous
    )

  assert.deepEqual(issue(), history.tools)
  const packaged = structuredClone(scope)
  const archives = ['create-app/asyra-design']

  packaged.relationshipMap.createAppPackages = archives
  assert.equal(issuedTools(packaged, outputs, previous), undefined)
  assert.deepEqual(
    issuedTools(
      packaged,
      { ...outputs, CI_CREATE_APP_READINESS_RESULT: 'success' },
      previous
    ).archives,
    archives
  )
  for (const patch of [
    { CI_TOOL_ATTEMPT: '2' },
    { CI_TOOL_INPUTS: '' },
    { CI_TOOL_DIGEST: 'wrong' },
    { CI_TOOL_ENVIRONMENT: '' },
    { CI_DEPENDENCY_JOB_RESULT: 'skipped' },
    { CI_SOURCE_CHECKS_RESULT: 'failure' }
  ]) {
    assert.equal(issue(patch), undefined)
  }

  const parent = { identity: previous, jobs: { toolchain: history.tools } }

  assert.deepEqual(admittedTools(parent), history.tools)
  const inherited = { ...parent, identity }

  assert.equal(admittedTools(inherited), undefined)
  inherited.jobs.checkoutValidation = { identity, origin: previous }
  assert.deepEqual(admittedTools(inherited), history.tools)
  inherited.jobs.checkoutValidation.origin = { ...previous, attempt: '2' }
  assert.equal(admittedTools(inherited), undefined)

  const entry = (file, c = 'a', mode = '100644') =>
    mode + ' blob ' + c.repeat(40) + '\t' + file + '\0'

  const key = (file, c, mode) =>
    installationKey(Buffer.from(entry('package.json') + entry(file, c, mode)))

  assert.equal(key(leaf, 'a'), key(leaf, 'b'))
  assert.notEqual(key(leaf, 'a'), key(leaf, 'a', '120000'))
  for (const file of [
    'yarn.lock',
    '.yarnrc.yml',
    'apps/asyra-design/package.json',
    '.yarn/patches/entry.patch',
    'scripts/ci/installed-tools.cjs',
    'scripts/__tests__/unregistered.test.cjs',
    '.github/workflows/main.yml'
  ]) {
    assert.notEqual(key(file, 'a'), key(file, 'b'), file)
    assert.equal(
      reusableTools(
        { ...history, changes: [leaf, file] },
        identity,
        inputs,
        image
      ),
      undefined,
      file
    )
  }

  const admit = (patch = {}) =>
    reusableTools(
      { ...history, tools: { ...history.tools, ...patch } },
      identity,
      inputs,
      image
    )

  assert.deepEqual(admit(), history.tools)
  for (const patch of [
    { environment: null },
    { environment: 'other' },
    { inputs: 'other' },
    { digest: '' },
    { origin: { ...previous, base: identity.head } },
    { origin: { ...previous, repository: 'fork' } },
    { origin: { ...previous, run: identity.run } },
    { origin: { ...previous, attempt: '0' } }
  ]) {
    assert.equal(admit(patch), undefined)
  }

  const called = []

  const restore = (digest) =>
    restoreTools(
      history.tools,
      () => digest,
      () => called.push('extract')
    )

  assert.equal(restore('wrong'), false)
  assert.deepEqual(called, [])
  assert.equal(restore(archive), true)
  assert.deepEqual(called, ['extract'])
  assert.throws(
    () =>
      restoreTools(
        history.tools,
        () => archive,
        () => {
          throw new Error('incomplete extraction')
        }
      ),
    /incomplete/
  )
})

test('10. Cross-push reuse - a shared checkout must execute exactly the admitted commands and prove every result', async () => {
  const { checkoutCommands, readCheckout } =
    await import('../ci/installed-tools.cjs')
  const { runCheckout } = await import('../ci/checkout-validation.mjs')
  const scope = fixture()
  const commands = checkoutCommands(scope)

  assert.deepEqual(commands, [
    'security-audit',
    'lint',
    'naming',
    'repository-tests'
  ])
  const archived = structuredClone(scope)

  archived.relationshipMap.createAppPackages = ['create-app/asyra-design']
  assert.equal(checkoutCommands(archived), undefined)
  archived.checkHistory.tools.archives = ['create-app/asyra-design']
  assert.deepEqual(checkoutCommands(archived), commands)
  archived.relationshipMap.createAppPackages = ['create-app/asyra-whiteboard']
  assert.equal(checkoutCommands(archived), undefined)
  const jobs = yaml.load(
    readFileSync('.github/workflows/main.yml', 'utf8')
  ).jobs

  for (const job of ['dependency-validation', 'source-checks']) {
    assert.match(jobs[job].if, /needs.scope.outputs.checkout_validation == ''/)
  }

  for (const step of jobs.scope.steps.filter(
    (s) =>
      s.run?.includes('yarn install') || s.run?.includes('workspaces focus')
  )) {
    assert.match(step.if, /steps.tools.outputs.restored == ''/)
  }

  assert.ok(
    !jobs.scope.steps.some((step) => step.run?.includes('TEST_JOB_DEADLINE_MS'))
  )
  const runner = jobs.scope.steps.find((s) => s.id === 'checkout_validation')

  assert.ok(runner.run.includes('checkout-validation.mjs'))
  assert.equal(runner.env.GH_TOKEN, undefined)
  assert.ok(runner.env.CI_CHECK_HISTORY)
  const calls = []

  const execute = (id) => {
    calls.push(id)

    return { id }
  }

  const record = runCheckout(scope, archive, execute)

  assert.deepEqual(calls, commands)
  assert.equal(runCheckout(scope, 'other', execute), undefined)
  assert.deepEqual(calls, commands)
  const env = {
    CI_CHECKOUT_VALIDATION: digestSelection(record),
    CI_CHECKOUT_OUTCOME: 'success',
    CI_SCOPE_RESULT: 'success',
    CI_DEPENDENCY_JOB_RESULT: 'skipped',
    CI_SOURCE_CHECKS_RESULT: 'skipped'
  }

  const verify = (patch = {}, data = record) =>
    readCheckout({ ...scope, checkoutValidation: data }, identity, {
      ...env,
      ...patch
    })

  assert.deepEqual(
    verify().reports,
    commands.slice(1).map((id) => ({ id }))
  )
  for (const patch of [
    { CI_CHECKOUT_VALIDATION: '' },
    { CI_SCOPE_RESULT: 'failure' },
    { CI_CHECKOUT_OUTCOME: 'skipped' },
    { CI_DEPENDENCY_JOB_RESULT: 'success' },
    { CI_SOURCE_CHECKS_RESULT: 'success' }
  ]) {
    assert.throws(() => verify(patch))
  }

  for (const patch of [
    { commands: commands.slice(1) },
    { commands: commands.concat('lint') },
    { tools: { ...scope.checkHistory.tools, digest: 'wrong' } },
    { identity: previous },
    { reports: record.reports.slice(1) }
  ]) {
    const bad = { ...record, ...patch }

    assert.throws(() =>
      verify({ CI_CHECKOUT_VALIDATION: digestSelection(bad) }, bad)
    )
  }

  for (const alter of [
    (m) => {
      m.checkHistory.changes.push('yarn.lock')
    },
    (m) => {
      m.relationshipMap.workspaceMatrix.push({ name: 'other' })
    },
    (m) => {
      m.relationshipMap.executionPlan.cadence = 'weekly'
    },
    (m) => {
      m.relationshipMap.fieldscopeProfileFiles = ['other']
    },
    (m) => {
      m.checkHistory.tools.install.mode = 'tools'
    }
  ]) {
    const other = structuredClone(scope)

    alter(other)
    assert.equal(checkoutCommands(other), undefined)
  }

  const guarded = structuredClone(scope)

  guarded.relationshipMap.executionPlan.checks.frameworkDeclarations.mode =
    'full'
  assert.equal(checkoutCommands(guarded), undefined)
  assert.throws(
    () =>
      runCheckout(scope, archive, () => {
        throw new Error('failed check')
      }),
    /failed check/
  )
})
