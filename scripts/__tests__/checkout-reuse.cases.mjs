import test from 'node:test'
import { planRevision } from '../ci/revision-impact.cjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import yaml from 'js-yaml'
import {
  selectInstallation,
  plannedInstallation
} from '../ci/installed-tools.cjs'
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
    modified: [leaf],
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

  scope.checkHistory.installation = selectInstallation(
    scope.checkHistory,
    identity,
    image,
    () => inputs
  )
  scope.testReview = {
    environment: image,
    identity,
    relationshipMapDigest: scope.relationshipMapDigest,
    files: [leaf]
  }
  scope.checkHistory = planRevision(
    scope,
    scope.checkHistory,
    undefined,
    classifyChanges([leaf], w, w).relationshipMap
  )

  return scope
}

test('10. Cross-push reuse - installation inputs and archive bytes must match before extraction', async () => {
  const { installationKey, restoreTools } =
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

  const root = { workspaces: ['apps/*', 'create-app/*'] }

  const key = (file, c, mode, manifest = { name: 'app' }) =>
    installationKey(
      Buffer.from(entry('package.json') + entry(file, c, mode)),
      (path) => (path === 'package.json' ? root : manifest)
    )

  for (const file of [
    leaf,
    '.gitignore',
    'apps/asyra-design/src/index.tsx',
    'create-app/starter-app/template/gitignore',
    'create-app/starter-app/template/package.json',
    'scripts/__tests__/unregistered.test.cjs'
  ]) {
    assert.equal(key(file, 'a'), key(file, 'b'), file)
    assert.equal(
      selectInstallation(
        { ...history, changes: [file] },
        identity,
        image,
        () => inputs
      ),
      digestSelection([identity, previous, image, image, history.tools, [file]])
    )
  }

  assert.notEqual(key('.gitignore', 'a'), key('.gitignore', 'b', '120000'))
  assert.notEqual(key(leaf, 'a'), key(leaf, 'a', '120000'))
  for (const file of [
    'yarn.lock',
    '.yarnrc.yml',
    '.yarn/patches/entry.patch',
    'scripts/ci/installed-tools.cjs',
    'scripts/ci/installation-inputs.cjs',
    'scripts/ci/workspace-installation.cjs',
    '.github/workflows/main.yml'
  ]) {
    assert.notEqual(key(file, 'a'), key(file, 'b'), file)
    assert.equal(
      selectInstallation(
        { ...history, changes: [leaf, file] },
        identity,
        image,
        () => key(file, 'b')
      ),
      undefined,
      file
    )
  }

  const appKey = (fields) =>
    key('apps/asyra-design/package.json', 'a', '100644', {
      name: 'app',
      ...fields
    })

  assert.equal(appKey({ scripts: { test: 'new' } }), appKey({}))
  assert.notEqual(appKey({ dependencies: { x: '1' } }), appKey({}))
  assert.equal(appKey({ scripts: { postinstall: 'node build.js' } }), '')
  assert.equal(appKey({ devDependencies: { x: 'file:./local' } }), '')

  const admit = (patch = {}) =>
    selectInstallation(
      { ...history, tools: { ...history.tools, ...patch } },
      identity,
      image,
      () => inputs
    )

  assert.equal(admit(), history.installation)
  let reads = 0

  const inspect = () => {
    reads++

    return inputs
  }

  const mixed = { ...history, changes: [leaf, '.gitignore'] }
  const planned = selectInstallation(mixed, identity, image, inspect)

  assert.equal(reads, 1)
  for (const stage of ['probe', 'restore', 'validation', 'collector']) {
    const replay = JSON.parse(
      JSON.stringify({ ...mixed, installation: planned })
    )

    assert.deepEqual(
      plannedInstallation(replay, identity, image),
      history.tools,
      stage
    )
    assert.equal(
      plannedInstallation(
        replay,
        { ...identity, integration: '2'.repeat(40) },
        image
      ),
      undefined
    )
    assert.equal(
      plannedInstallation(
        { ...replay, changes: ['yarn.lock'] },
        identity,
        image
      ),
      undefined
    )
  }

  assert.equal(
    selectInstallation(
      { ...mixed, changes: ['yarn.lock'] },
      identity,
      image,
      () => '0'.repeat(64)
    ),
    undefined
  )
  assert.equal(reads, 1)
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
  archived.checkHistory.installation = selectInstallation(
    archived.checkHistory,
    identity,
    image,
    () => inputs
  )
  assert.deepEqual(checkoutCommands(archived), commands)
  // Tool availability cannot validate changed package contents.
  archived.checkHistory.changes = ['create-app/asyra-design/bin/index.js']
  archived.checkHistory.installation = selectInstallation(
    archived.checkHistory,
    identity,
    image,
    () => inputs
  )
  assert.equal(checkoutCommands(archived), undefined)
  archived.checkHistory.changes = [leaf]
  archived.checkHistory.installation = selectInstallation(
    archived.checkHistory,
    identity,
    image,
    () => inputs
  )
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

test('10. Cross-push reuse - every worker restores only its precise installation before invoking Yarn', async () => {
  const { jobs } = yaml.load(readFileSync('.github/workflows/main.yml', 'utf8'))

  for (const job of [
    'dependency-validation',
    'workspace-builds',
    'workspace-validation'
  ]) {
    const { steps, permissions } = jobs[job]
    const restore = steps.findIndex((s) => s.id === 'installed')

    assert.ok(restore > 0, job)
    assert.equal(permissions.actions, 'read')
    const step = steps[restore]

    assert.match(
      step.env.CI_INSTALL_INPUTS,
      /needs.scope.outputs.install_inputs/
    )
    assert.match(step.env.CI_INSTALLATIONS, /needs.scope.outputs.installations/)
    const installs = steps.filter((s) =>
      s.run?.match(/yarn (workspaces focus|install)/)
    )

    assert.equal(installs.length, 2)
    for (const s of [...installs, ...steps.filter((s) => s.with?.cache)]) {
      assert.ok(restore < steps.indexOf(s))
      assert.match(s.if, /steps\.installed\.outputs\.restored == ''/)
    }

    if (job !== 'dependency-validation') {
      assert.equal(step.env.WORKSPACE_NAMES, installs[0].env.WORKSPACE_NAMES)
      const snapshot = steps.findIndex((s) => s.id === 'snapshot')

      assert.ok(
        snapshot > steps.indexOf(installs[1]) &&
          snapshot <
            steps.findIndex((s) => ['build', 'workspace-checks'].includes(s.id))
      )
      assert.match(
        steps[snapshot].if,
        /steps\.installed\.outputs\.restored == ''/
      )
    }
  }

  const source = jobs['dependency-validation'].steps

  assert.ok(
    source.findIndex((s) => s.id === 'clean_installation') <
      source.findIndex((s) => s.id === 'security_audit')
  )
  assert.match(
    source.find((s) => s.id === 'clean_installation').if,
    /framework_declaration_tasks == ''/
  )
  assert.equal(
    jobs.scope.outputs.install_inputs,
    '${{ steps.parser.outputs.install_inputs }}'
  )
  assert.equal(
    jobs.scope.outputs.installations,
    '${{ steps.sync.outputs.installations }}'
  )
  assert.equal(
    jobs.scope.steps.find((s) => s.id === 'probe').env.CI_INSTALL_INPUTS,
    jobs.scope.outputs.install_inputs
  )
  const {
    profileKey,
    installationCatalog,
    findInstallation,
    restoreInstallation
  } = await import('../ci/workspace-installation.cjs')
  const base = { inputs, environment: image, mode: 'focus' }

  const key = (owners, patch = {}) => profileKey({ ...base, owners, ...patch })

  const owners = ['@asyra/design', '@asyra/asyra-design']
  const profile = key(owners)

  assert.match(profile, /^[0-9a-f]{64}$/)
  assert.equal(profile, key([...owners].reverse()))
  for (const name of readWorkspaceManifests(process.cwd()).keys()) {
    assert.notEqual(key([name]), profile)
    assert.notEqual(key([name]), key([name], { mode: 'tools' }))
  }

  const history = fixture().checkHistory
  const name = 'installed-' + previous.attempt + '-' + profile + '-' + archive
  const artifact = { name, expired: false }
  const catalog = installationCatalog(history, identity, inputs, image, [
    artifact
  ])
  const request = { ...base, owners }
  const record = findInstallation(catalog, request)

  assert.deepEqual(record, { name, digest: archive, run: previous.run })
  assert.equal(
    findInstallation(catalog, { ...request, mode: 'project' }).name,
    'source-tools-' + previous.run
  )
  for (const patch of [
    { environment: archive },
    { inputs: archive },
    { owners: owners.slice(1) },
    { mode: 'tools' },
    { inputs: '' },
    { environment: '' }
  ]) {
    assert.equal(findInstallation(catalog, { ...request, ...patch }), undefined)
  }

  for (const invalid of [
    [{ name, expired: true }],
    [{ ...artifact, name: name.replace('installed-', 'installed-0') }],
    [artifact, artifact]
  ]) {
    assert.equal(
      findInstallation(
        installationCatalog(history, identity, inputs, image, invalid),
        request
      ),
      undefined
    )
  }

  const retained = { inputs, environment: image, entries: catalog }
  const follow = {
    ...history,
    workspaces: { installations: retained },
    tools: undefined,
    installation: undefined
  }

  assert.deepEqual(
    findInstallation(
      installationCatalog(follow, identity, inputs, image, []),
      request
    ),
    record
  )
  for (const patch of [
    { repository: 'fork' },
    { run: identity.run },
    { base: identity.head },
    { attempt: '0' }
  ]) {
    assert.deepEqual(
      installationCatalog(
        { ...history, identity: { ...previous, ...patch } },
        identity,
        inputs,
        image,
        [artifact]
      ),
      {}
    )
  }

  assert.equal(
    findInstallation(
      installationCatalog(follow, identity, archive, image, []),
      request
    ),
    undefined
  )
  assert.equal(
    findInstallation(
      installationCatalog(follow, identity, inputs, archive, []),
      request
    ),
    undefined
  )
  assert.equal(
    restoreInstallation(record, {
      download: () => {
        throw new Error('expired')
      }
    }),
    false
  )
  const calls = []

  const restore = (record, hash = archive) =>
    restoreInstallation(record, {
      download: () => calls.push('download'),

      hash: () => hash,

      extract: () => calls.push('extract')
    })

  assert.equal(restore(undefined), false)
  assert.deepEqual(calls, [])
  assert.equal(restore(record, 'broken'), false)
  assert.deepEqual(calls, ['download'])
  assert.equal(restore(record), true)
  assert.deepEqual(calls, ['download', 'download', 'extract'])
})
