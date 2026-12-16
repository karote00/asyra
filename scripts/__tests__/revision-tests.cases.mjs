import assert from 'node:assert/strict'
import test from 'node:test'
import { identity } from './workflow-fixtures.cjs'
import {
  fixture,
  plan,
  before,
  environment,
  supervisor,
  design,
  utils,
  all
} from './revision-fixtures.mjs'
import { planRevision } from '../ci/revision-impact.cjs'

test('10. Cross-push reuse - a reviewed test edit runs only its owner and inherits complete routing evidence', async () => {
  const { executeCheck } = await import('../run-ci-checks.mjs')
  const { validReceipt } = await import('../ci/check-receipts.cjs')
  const { requiredCases, routingFiles } =
    await import('../ci/routing-contract.cjs')
  const { scope, run, history } = fixture([supervisor])
  const name = 'repositoryScripts'

  scope.checkHistory = run()
  const { checkHistoryDigest } = await import('../ci/check-reuse.cjs')
  const { digestSelection } = await import('../ci/validation-parity.cjs')
  const bound = digestSelection(scope.checkHistory)

  checkHistoryDigest(scope, bound)
  assert.throws(() =>
    checkHistoryDigest(
      { ...scope, testReview: { ...scope.testReview, files: [] } },
      bound
    )
  )
  const calls = []
  const report = await executeCheck(
    scope.executionPlan,
    name,
    {
      identity,
      relationshipMapDigest: scope.relationshipMapDigest,

      [name]: ({ tests }) => {
        calls.push(tests)

        return { status: 'passed', executedTests: tests }
      }
    },
    scope,
    environment
  )

  assert.deepEqual(calls, [[supervisor]])
  assert.deepEqual(report.checks[name].routingCases, requiredCases)
  assert.deepEqual(
    report.checks[name].executedTests,
    history.contracts[name].tests
  )
  assert.equal(validReceipt(scope, identity, report, name), true)
  const { validCheckResults } = await import('../ci/check-receipts.cjs')
  const actual = {}

  for (const check of ['lint', 'naming']) {
    const other = await executeCheck(
      scope.executionPlan,
      check,
      {
        identity,
        relationshipMapDigest: scope.relationshipMapDigest,

        [check]: ({ inputs }) => ({
          status: 'passed',
          executedFiles: inputs,
          excludedFiles: []
        })
      },
      scope,
      environment
    )

    actual[check] = other.checks[check]
  }

  const combined = (result) => ({
    ...report,
    checks: { ...actual, [name]: result }
  })

  assert.ok(validCheckResults(scope, identity, combined(report.checks[name])))
  const incomplete = await executeCheck(
    scope.executionPlan,
    name,
    {
      identity,
      relationshipMapDigest: scope.relationshipMapDigest,

      [name]: () => ({ status: 'passed', executedTests: [] })
    },
    scope,
    environment
  )

  assert.equal(incomplete.checks[name].status, 'failed')
  for (const patch of [
    { executedTests: [] },
    { executedTests: [supervisor, ...routingFiles] },
    { routingCases: requiredCases }
  ]) {
    const forged = structuredClone(report)

    Object.assign(forged.checks[name].delta, patch)
    assert.equal(validReceipt(scope, identity, forged, name), false)
    assert.equal(
      validCheckResults(scope, identity, combined(forged.checks[name])),
      false
    )
    assert.equal(
      run({ checks: combined(forged.checks[name]).checks }).impact.checks[name],
      undefined
    )
  }

  for (const patch of [
    { executedTests: [] },
    { routingCases: requiredCases.slice(1) },
    { status: 'failed' },
    { reuse: { kind: 'incremental', files: [supervisor], from: before } },
    { delta: { status: 'passed', executedTests: [supervisor] } }
  ]) {
    const checks = {
      ...history.checks,
      [name]: { ...history.checks[name], ...patch }
    }

    assert.equal(run({ checks }).impact.checks[name], undefined)
  }

  const unrelated = fixture(
    [utils],
    all,
    all.filter((f) => f !== utils)
  )

  assert.equal(unrelated.run().impact.checks[name]?.kind, 'reuse')
  for (const file of routingFiles) {
    assert.deepEqual(
      fixture([file], [...all, file]).run().impact.checks[name]?.files,
      [file]
    )
  }
})

test('10. Cross-push reuse - changed test membership and incomplete source review cannot inherit a body check', async () => {
  const { scope, run } = fixture([supervisor])
  const { routingFiles } = await import('../ci/routing-contract.cjs')

  const retainsInventory = (history) => {
    const proof = run(history).impact.checks.repositoryScripts
    const files = proof
      ? proof.files
      : scope.executionPlan.checks.repositoryScripts.tests

    for (const file of [
      supervisor,
      ...routingFiles,
      'scripts/__tests__/cadence-inventory.test.mjs'
    ]) {
      assert.ok(files?.includes(file), file)
    }
  }

  for (const history of [
    { modified: [] },
    { modified: undefined },
    { deleted: [supervisor] }
  ]) {
    retainsInventory(history)
  }

  const review = scope.testReview

  for (const change of [
    { files: [] },
    { environment: 'another' },
    { from: identity },
    { identity: before },
    { relationshipMapDigest: 'unrelated' }
  ]) {
    scope.testReview = { ...review, ...change }
    retainsInventory()
  }

  scope.testReview = undefined
  retainsInventory()
  const mixed = fixture([supervisor, 'scripts/ci/check-reuse.cjs'])

  assert.equal(mixed.run().impact.checks.repositoryScripts, undefined)
})

test('10. Cross-push reuse - scoped admission checks syntax deadlines and indirect calls on the same source', async () => {
  const { reviewSourceTests } = await import('../ci/source-test-boundary.mjs')
  const helper = 'apps/asyra-sim/scripts/bridge.mjs'

  const inspect = (
    code,
    other = 'export const valid = true',
    file = supervisor
  ) =>
    reviewSourceTests([{ file, pullRequest: 'edited' }], {
      sources: new Map([
        [file, code],
        [helper, other]
      ]),
      reviewTests: [file]
    })

  const cli = 'scripts/__tests__/ci-cadence.test.mjs'
  const driver =
    'apps/asyra-design/test-data/knowledge-evaluation/__tests__/consultation.test.mjs'

  assert.throws(
    () => inspect("require.resolve('playwright/cli')", undefined, cli),
    /ci-cadence/
  )
  assert.throws(
    () => inspect("import type {Page} from 'playwright'", undefined, driver),
    /consultation/
  )
  const support = 'apps/asyra-bim/scripts/browser-reports.mjs'

  const inspectSupport = (source) =>
    reviewSourceTests([{ file: driver, pullRequest: 'edited' }], {
      sources: new Map([
        [driver, "import '../../../../asyra-bim/scripts/browser-reports.mjs'"],
        [support, source]
      ]),
      reviewTests: [support]
    })

  assert.throws(
    () => inspectSupport("import type {Page} from 'playwright'"),
    /browser-reports/
  )
  assert.deepEqual(
    inspectSupport('export const run = () => 1; run()').violations,
    []
  )
  const valid = inspect(
    "import '../bridge.mjs'; test('ok', {timeout: 0}, () => {})"
  )

  assert.deepEqual(valid.reviewedTests, [supervisor])
  assert.deepEqual(valid.files, [supervisor, helper])
  assert.deepEqual(valid.violations, [])
  for (const source of [
    "test('broken', () => {",
    "it('slow', { timeout: 10 }, () => {})",
    'beforeEach(() => {}, 20)',
    'test.setTimeout(123)'
  ]) {
    assert.throws(() => inspect(source), /supervise-tests-ci/)
  }

  assert.throws(
    () => inspect('// flow-inspector', undefined, design),
    /test-entrypoints/
  )
  assert.throws(
    () =>
      inspect(
        'export const disabled = true',
        undefined,
        'scripts/__tests__/app-update-fixtures.test.mjs'
      ),
    /app-update-fixtures/
  )
  for (const other of [
    "import 'playwright'",
    "import driver = require('@playwright/test')",
    "require.resolve('playwright/cli')",
    "import {run as launch} from 'node:test'; launch()",
    "const {run} = require('node:test'); run()",
    "import * as suite from 'node:test'; const invoke=suite.run; invoke()",
    "require('node:test').run()",
    "import {startVitest} from 'vitest/node'; startVitest('test')",
    "execSync('yarn vitest --config vitest.config.ts run')",
    "execSync('npx vitest --passWithNoTests')",
    "import { execFileSync } from 'node:child_process'; execFileSync('node', ['--test'])"
  ]) {
    assert.ok(inspect("import '../bridge.mjs'", other).violations.length, other)
  }
})

test('10. Cross-push reuse - Git membership and mode changes cannot claim a content edit', async () => {
  const { revisionPaths } = await import('../ci/target-sync.mjs')

  const row = (modes, status, file) =>
    ':' + modes + ' 1234567 89abcde ' + status + '\0' + file + '\0'

  const paths = revisionPaths(
    Buffer.from(
      [
        row('100644 100644', 'M', supervisor),
        row('100755 100755', 'M', design),
        row('000000 100644', 'A', 'added.test.ts'),
        row('100644 000000', 'D', 'deleted.test.ts'),
        row('100644 100755', 'M', 'changed-mode.test.ts')
      ].join('')
    )
  )

  assert.deepEqual(paths.modified, [supervisor, design])
  assert.deepEqual(paths.deleted, ['deleted.test.ts'])
  assert.equal(paths.changes.length, 5)
  assert.equal(
    revisionPaths(Buffer.from(row('120000 120000', 'M', supervisor))),
    undefined
  )
  assert.throws(() =>
    revisionPaths(Buffer.from(':100644 100644 1234567 89abcde M\0'))
  )
})

test('10. Cross-push reuse - scope follows only reviewed changed roots under the same authenticated graph', async () => {
  const { sourceBoundaryPlan, reviewSourceTests } =
    await import('../ci/source-test-boundary.mjs')
  const { scope, history } = fixture([supervisor])
  const entries = [supervisor, design].map((file) => ({
    file,
    pullRequest: 'affected'
  }))
  const graph = {
    identity: before,
    relationshipMapDigest: scope.relationshipMapDigest,
    environment
  }

  const select = (patch = {}) =>
    sourceBoundaryPlan(
      scope,
      entries,
      { ...history, testReview: graph, ...patch },
      environment
    )

  const next = select()

  assert.deepEqual(next.roots, [supervisor])
  assert.deepEqual(next.matrix, [])
  assert.deepEqual(next.from, before)
  const mixed = select({
    changes: [supervisor, '.gitignore'],
    modified: [supervisor, '.gitignore']
  })

  assert.deepEqual(mixed, next)
  const sources = new Map([
    [supervisor, "import '../helper.mjs'"],
    ['apps/asyra-sim/scripts/helper.mjs', "import 'playwright'"],
    [design, "import 'unrelated'"]
  ])
  const review = reviewSourceTests(entries, { ...next, sources })

  assert.ok(review.violations.length)
  assert.deepEqual(review.files, [
    supervisor,
    'apps/asyra-sim/scripts/helper.mjs'
  ])
  for (const patch of [
    { testReview: undefined },
    { testReview: { ...graph, identity } },
    { testReview: { ...graph, relationshipMapDigest: 'bad' } },
    { testReview: { ...graph, environment: 'another' } },
    { modified: [] },
    { deleted: [supervisor] },
    { changes: [supervisor, 'scripts/ci/check-reuse.cjs'] },
    { changes: [supervisor, supervisor] },
    {
      changes: [supervisor, 'apps/asyra-sim/scripts/helper.mjs'],
      modified: [supervisor, 'apps/asyra-sim/scripts/helper.mjs']
    }
  ]) {
    const selected = select(patch)

    assert.deepEqual(selected.roots, [supervisor, design])
    assert.equal(selected.from, undefined)
  }
})

test('10. Cross-push reuse - every registered test retains only its direct consumers', async (t) => {
  const { hostedTests } = await import('../ci/ci-script-selection.cjs')
  const { relationshipPolicy } = await import('../ci-scope.mjs')
  const paths = [
    ...new Set([...all, ...hostedTests, ...relationshipPolicy.namingTests])
  ]
  const { scope, history } = fixture(paths, paths)

  for (const file of [...hostedTests, ...relationshipPolicy.namingTests]) {
    const delta = plan([file]).relationshipMap
    const next = planRevision(
      { ...scope, testReview: { ...scope.testReview, files: [file] } },
      { ...history, changes: [file], modified: [file] },
      undefined,
      delta
    )
    const action = next.impact.checks.repositoryScripts
    const required = new Set(hostedTests.includes(file) ? [file] : [])

    assert.ok(action, file)
    assert.deepEqual(action.files ?? [], [...required].sort(), file)
  }

  t.diagnostic(
    hostedTests.length +
      ' repository contracts and ' +
      relationshipPolicy.namingTests.length +
      ' naming tests checked'
  )
})

test('10. Cross-push reuse - repository summaries must match requested files in both directions', async () => {
  const { default: report } = await import('../ci/node-test-reporter.mjs')
  const oldArgs = process.argv
  const oldStatus = process.exitCode
  const another = 'scripts/__tests__/workflow-cli.test.cjs'

  const summary = (file) => ({
    type: 'test:summary',
    data: { file, success: true, counts: { passed: 1 } }
  })

  try {
    for (const [requested, results, success] of [
      [[supervisor], [supervisor], true],
      [[supervisor, another], [supervisor], false],
      [[supervisor], [supervisor, another], false],
      [[supervisor], [supervisor, supervisor], false]
    ]) {
      process.argv = [process.execPath, ...requested]
      process.exitCode = 0
      const output = await Array.fromAsync(report(results.map(summary)))

      assert.equal(process.exitCode, success ? 0 : 1, results.join())
      assert.equal(output.length === 0, success)
    }
  } finally {
    process.argv = oldArgs
    process.exitCode = oldStatus
  }
})
