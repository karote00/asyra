import assert from 'node:assert/strict'
import test from 'node:test'
import { readWorkspaceManifests, classifyChanges } from '../ci-scope.mjs'
import { identity, checkResultsFor } from './workflow-fixtures.cjs'
import { planRevision } from '../ci/revision-impact.cjs'
import { workspaceProof } from '../ci/workspace-reuse.cjs'
import { digestSelection } from '../ci/validation-parity.cjs'

const manifests = readWorkspaceManifests(process.cwd())

const plan = (paths) => ({
  ...classifyChanges(paths, manifests, manifests),
  identity,
  version: 2
})

const before = { ...identity, run: '101', head: '1'.repeat(40) }
const environment = 'a'.repeat(64)
const design = 'apps/asyra-design/__tests__/test-entrypoints.test.mjs'
const utils = 'packages/utils/src/__tests__/number.test.ts'
const sim = 'apps/asyra-sim/src/init/__tests__/app-environment.test.ts'
const field = 'apps/asyra-fieldscope/src/domain/__tests__/crop-detail.test.ts'
const all = [
  'scripts/ci/check-reuse.cjs',
  'eslint.config.js',
  'scripts/deps-validate.js',
  'apps/asyra-design/vite.config.ts',
  design,
  sim,
  utils,
  field,
  sim.replace('app-environment', 'bootstrap'),
  utils.replace('number', 'setter'),
  field.replace('crop-detail', 'crop-layout')
]

function fixture(changes, paths = all, previous = paths) {
  const scope = plan(paths)
  const old = plan(previous)
  const contracts = old.executionPlan.checks
  const checks = checkResultsFor(old).checks

  for (const c of Object.values(checks)) {
    c.environment = environment
  }

  const rows = old.workspaceMatrix
  const history = {
    changes,
    identity: before,
    environment,
    checks,
    contracts,
    guards: { dependencyValidation: { status: 'success', environment } },
    selection: Object.fromEntries(
      [...Object.entries(contracts), ...rows.map((w) => [w.directory, w])].map(
        ([key, c]) => [key, digestSelection(c)]
      )
    ),
    workspaces: workspaceProof(
      { ...old, identity: before },
      rows.map((w) => ({ workspace: w.name, environment, status: 'success' })),
      null,
      environment
    )
  }

  const run = (override = {}) =>
    planRevision(
      scope,
      { ...history, ...override },
      undefined,
      plan(changes).relationshipMap
    )

  return { scope, history, run }
}

test('10. Cross-push reuse - project checks consume exact file and directory deltas after a broad push', async () => {
  const { run, history } = fixture([design])
  const { impact } = run()

  assert.deepEqual(impact.checks.lint.files, [design])
  assert.deepEqual(impact.checks.naming.files, [design])
  assert.deepEqual(impact.dependencyWork.files, [design])
  assert.deepEqual(impact.dependencyWork.directories, ['apps/asyra-design'])
  assert.ok(
    impact.checks.repositoryScripts.files.includes(
      'scripts/__tests__/routing-acceptance.test.mjs'
    )
  )
  assert.ok(
    impact.checks.repositoryScripts.files.length <
      history.checks.repositoryScripts.executedTests.length
  )
  assert.equal(run({ guards: {} }).impact.dependencyWork, undefined)
  assert.deepEqual(run({ environment: 'another' }).impact.checks, {})
  const mixed = fixture(
    [utils, design],
    all,
    all.filter((f) => f !== design)
  ).run().impact

  const expanded = fixture([utils, design], [utils, design], [utils]).run()
    .impact.dependencyWork

  assert.deepEqual(expanded.files, [utils])
  assert.deepEqual(expanded.fullDirectories, ['apps/asyra-design'])
  assert.deepEqual(mixed.dependencyWork.files, [design, utils])
  assert.deepEqual(mixed.checks.lint.files, [design, utils])
  assert.equal(
    fixture(['eslint.config.js']).run().impact.checks.lint,
    undefined
  )
})

test('10. Cross-push reuse - test groups narrow independently without running the cumulative command', async () => {
  for (const [file, runner] of [
    [design, 'direct'],
    [sim, 'test:ci'],
    [field, 'test:affected'],
    [utils, 'vitest']
  ]) {
    const { run, scope } = fixture([file])
    const owner = scope.workspaceMatrix.find((w) =>
      file.startsWith(w.directory + '/')
    )
    const result = run()
    const work = result.impact.groups[owner.name]

    assert.deepEqual(
      work.selection.inputs,
      [runner === 'vitest' ? file : file.slice(owner.directory.length + 1)],
      file
    )
    assert.equal(work.selection.runner.command, runner)
    assert.deepEqual(work.from, before)
    assert.equal(work.selection.additional, undefined)
    assert.equal(
      result.impact.schedule.jobs.flatMap((j) => j.members).length,
      1
    )
    assert.deepEqual(run({ environment: 'different' }).impact.groups, {})
    assert.deepEqual(run({ workspaces: undefined }).impact.groups, {})
  }

  const { run } = fixture(['apps/asyra-design/vite.config.ts'])

  assert.deepEqual(run().impact.groups, {})
})

test('10. Cross-push reuse - every ordinary workspace isolates its own changed test and rejects stale history', async (t) => {
  const { repositoryFiles, testInventory } =
    await import('../ci/cadence-inventory.mjs')
  const { projectInput } = await import('../ci/project-inputs.cjs')
  const entries = testInventory(repositoryFiles()).filter(
    (e) => e.pullRequest !== 'none'
  )
  const owners = [...manifests.values()].filter(
    (w) =>
      w.testTask === 'test:ci' && projectInput(w.directory + '/package.json')
  )
  const samples = owners.map((owner) => {
    const candidates = entries.filter((e) =>
      e.file.startsWith(owner.directory + '/')
    )
    const sample = candidates.find(
      (e) =>
        e.file.startsWith(owner.directory + '/src/') ||
        e.file.startsWith(owner.directory + '/__tests__/')
    )

    assert.ok(sample, owner.name)

    return sample.file
  })
  const { scope, history } = fixture(samples, samples)

  assert.equal(scope.workspaceMatrix.length, owners.length)
  for (const [i, file] of samples.entries()) {
    const { name, directory } = owners[i]
    const delta = plan([file]).relationshipMap
    const next = planRevision(
      scope,
      { ...history, changes: [file] },
      undefined,
      delta
    )

    assert.deepEqual(
      next.impact.schedule.jobs.flatMap((job) => job.members),
      [name],
      file
    )
    assert.equal(next.impact.reused.length, owners.length - 1, file)
    const selected = next.impact.groups[name]?.selection

    assert.ok(selected, file)
    assert.deepEqual(
      selected.inputs,
      [selected.mode === 'related' ? file : file.slice(directory.length + 1)],
      file
    )
    assert.equal(selected.additional, undefined)
    assert.deepEqual(next.impact.dependencyWork?.files, [file], file)
    assert.deepEqual(next.impact.checks.lint?.files, [file], file)
    assert.deepEqual(next.impact.checks.naming?.files, [file], file)
    const corrupt = planRevision(
      scope,
      {
        ...history,
        changes: [file],
        selection: { ...history.selection, [directory]: 'stale' }
      },
      undefined,
      delta
    )

    assert.equal(corrupt.impact.groups[name], undefined, file)
  }

  t.diagnostic(owners.length + ' ordinary workspace runners checked')
})

test('10. Cross-push reuse - the collector rejects extra missing and mismatched delta work', async () => {
  const { executeCheck } = await import('../run-ci-checks.mjs')
  const { validReceipt } = await import('../ci/check-receipts.cjs')
  const { readGuardReceipts } = await import('../ci/check-reuse.cjs')
  const { requiredCases } = await import('../ci/routing-contract.cjs')
  const { dependencyCommand } = await import('../validation-checks.mjs')
  const { run, scope } = fixture(
    [design],
    all,
    all.filter((f) => f !== design)
  )

  scope.relationshipMapDigest = digestSelection(scope.relationshipMap)
  scope.checkHistory = run()
  const { checks, dependencyWork: work } = scope.checkHistory.impact

  for (const name of ['lint', 'naming', 'repositoryScripts']) {
    const seen = []
    const commands = {
      identity,
      relationshipMapDigest: scope.relationshipMapDigest,

      [name]: (selection) => {
        seen.push(selection.tests ?? selection.inputs)

        return name === 'repositoryScripts'
          ? {
              status: 'passed',
              executedTests: selection.tests,
              routingCases: [...requiredCases]
            }
          : {
              status: 'passed',
              executedFiles: selection.inputs,
              excludedFiles: []
            }
      }
    }
    const report = await executeCheck(
      scope.executionPlan,
      name,
      commands,
      scope,
      environment
    )

    assert.deepEqual(seen, [checks[name].files])
    assert.equal(validReceipt(scope, identity, report, name), true, name)
    for (const files of [[], [...checks[name].files, sim]]) {
      const altered = structuredClone(report)

      altered.checks[name].delta[
        name === 'repositoryScripts' ? 'executedTests' : 'executedFiles'
      ] = files
      assert.equal(validReceipt(scope, identity, altered, name), false, name)
    }

    report.checks[name].environment = 'wrong'
    assert.equal(validReceipt(scope, identity, report, name), false, name)
  }

  assert.deepEqual(dependencyCommand(work).args, [
    'scripts/deps-validate.js',
    '--workspace',
    'apps/asyra-design',
    '--file',
    design
  ])
  const name = 'dependencyValidation'
  const guard = {
    identity,
    digest: scope.relationshipMapDigest,
    name,
    environment,
    status: 'success',
    work
  }

  const read = (receipt) =>
    readGuardReceipts(
      scope,
      { CI_GUARD_DEPENDENCYVALIDATION: JSON.stringify(receipt) },
      identity
    )

  assert.deepEqual(read(guard)[name], guard)
  assert.throws(() => read({ ...guard, work: { ...work, files: [sim] } }))
  assert.throws(() => read({ ...guard, work: undefined }))
  const deletion = run({ deleted: [design] })

  assert.equal(deletion.impact.dependencyWork?.files, undefined)
  const mismatch = planRevision(
    scope,
    scope.checkHistory,
    undefined,
    plan([utils]).relationshipMap
  )

  assert.deepEqual(mismatch.impact.groups, {})
  assert.deepEqual(mismatch.impact.checks, {})
  assert.deepEqual(mismatch.impact.reused, [])
})

test('10. Cross-push reuse - an isolated direct test can use the verified checkout and compiled owner', async () => {
  const { checkoutCommands, selectInstallation } =
    await import('../ci/installed-tools.cjs')
  const { scope, history, run } = fixture([design])
  const owner = scope.workspaceMatrix.find(
    (w) => w.directory === 'apps/asyra-design'
  )
  const inputs = '1'.repeat(64),
    digest = '2'.repeat(64)

  history.tools = {
    origin: before,
    environment,
    inputs,
    digest,
    install: { mode: 'project' }
  }
  // The probe and the scope producer serialize the same identity in different orders.
  const { repository, run: runId, attempt, head, base, integration } = identity
  const probe = { repository, run: runId, attempt, head, base, integration }

  history.installation = selectInstallation(
    history,
    probe,
    environment,
    () => inputs
  )
  history.workspaces.bundle = {
    environment,
    identity: before,
    digest,
    owners: [owner.name]
  }
  scope.checkHistory = run()
  const admission = JSON.parse(JSON.stringify(scope))

  assert.ok(checkoutCommands(admission)?.includes('repository-tests'))
  for (const key of Object.keys(identity)) {
    assert.equal(
      checkoutCommands({
        ...admission,
        identity: { ...identity, [key]: identity[key] + '1' }
      }),
      undefined,
      key
    )
  }

  assert.ok(scope.checkHistory.impact.schedule.builds.includes(owner.name))
  const production = fixture(['apps/asyra-design/src/index.ts'])

  production.history.workspaces.bundle = history.workspaces.bundle
  assert.equal(production.run().impact.bundle, undefined)
})

test('10. Cross-push reuse - registered repository contracts in app and tool directories do not restart products', async () => {
  const { checkoutCommands, selectInstallation } =
    await import('../ci/installed-tools.cjs')
  const files = [
    'apps/asyra-sim/scripts/__tests__/supervise-tests-ci.test.mjs',
    'scripts/docs/__tests__/public-content-contract.test.mjs',
    '.github/__tests__/app-cloudflare.test.mjs'
  ]

  assert.equal(
    plan([files[0]]).executionPlan.checks.dependencyValidation.mode,
    'not-selected'
  )
  const { scope, history, run } = fixture(files, [...all, ...files])
  const inputs = '1'.repeat(64)
  const archives = ['create-app/asyra-design']

  scope.relationshipMap.createAppPackages = archives
  history.tools = {
    origin: before,
    environment,
    inputs,
    digest: '2'.repeat(64),
    archives,
    install: { mode: 'project' }
  }
  history.installation = selectInstallation(
    history,
    identity,
    environment,
    () => inputs
  )
  scope.checkHistory = run()
  const { impact } = scope.checkHistory

  assert.equal(impact.reused.length, scope.workspaceMatrix.length)
  assert.deepEqual(impact.schedule.jobs, [])
  assert.deepEqual(impact.dependencyWork?.files, [files[0]])
  assert.ok(checkoutCommands(scope)?.includes('repository-tests'))
  for (const file of files) {
    assert.ok(impact.checks.repositoryScripts.files.includes(file), file)
  }
})
