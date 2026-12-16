import assert from 'node:assert/strict'
import test from 'node:test'
import { identity } from './workflow-fixtures.cjs'
import {
  fixture,
  before,
  supervisor,
  all,
  sim,
  design,
  field,
  utils
} from './revision-fixtures.mjs'
import { planRevision } from '../ci/revision-impact.cjs'
import { revisionMap } from '../ci/target-sync.mjs'

test('10. Cross-push reuse - reviewed source and documentation edits keep only actual consumers', async () => {
  const { reviewRevisionInputs } = await import('./source-audits.cjs')
  const cases = [
    ['apps/asyra-design/src/index.tsx'],
    ['sdk/design/src/index.ts'],
    ['packages/utils/src/index.ts'],
    ['create-app/asyra-design/bin/index.js'],
    ['apps/asyra-bim/scripts/verify-app.mjs'],
    ['docs/ai/framework/README.md'],
    ['docs/ai/workflows/app-cloudflare.md'],
    ['docs/ai/workflows/local-affected-validation.md', supervisor],
    ['apps/asyra-design/src/index.tsx', supervisor, '.gitignore']
  ]

  for (const changes of cases) {
    const paths = [...new Set([...all, ...changes])]
    const { scope, history } = fixture(changes, paths)
    const delta = revisionMap(history)
    const required = delta.executionPlan.checks.repositoryScripts.tests ?? []
    const inputs = changes.filter((f) => f !== supervisor && f !== '.gitignore')

    scope.testReview.files = changes.filter((f) => f === supervisor)
    scope.testReview.inputs = inputs

    const selected = (patch = {}, proof = scope.testReview) => {
      const action = planRevision(
        { ...scope, testReview: proof },
        { ...history, ...patch },
        undefined,
        delta
      ).impact.checks.repositoryScripts

      return action
        ? (action.files ?? [])
        : scope.executionPlan.checks.repositoryScripts.tests
    }

    assert.deepEqual(selected(), required, changes.join(', '))
    assert.deepEqual(reviewRevisionInputs(inputs), inputs)
    for (const patch of [{ modified: [] }, { deleted: inputs }]) {
      assert.ok(
        selected(patch).includes('scripts/__tests__/cadence-inventory.test.mjs')
      )
    }

    for (const proof of [
      { inputs: [] },
      { identity: before },
      { environment: 'other' },
      { relationshipMapDigest: 'bad' }
    ]) {
      assert.ok(
        selected({}, { ...scope.testReview, ...proof }).includes(
          'scripts/__tests__/cadence-inventory.test.mjs'
        )
      )
    }
  }
})

test('10. Cross-push reuse - file checks preserve hosting handoff timing and syntax contracts', async () => {
  const { reviewRevisionInputs } = await import('./source-audits.cjs')

  for (const [file, text] of [
    ['apps/asyra-design/src/index.tsx', "import 'vercel'"],
    ['docs/public/start/install-skill.md', 'npx skills add'],
    ['docs/ai/workflows/example.md', 'flow-inspector'],
    ['apps/asyra-bim/scripts/verify-app.mjs', '// flow-inspector'],
    ['create-app/asyra-design/bin/index.js', 'if ('],
    ['apps/asyra-sim/scripts/helpers.cases.mjs', 'test.setTimeout(10)']
  ]) {
    assert.throws(
      () => reviewRevisionInputs([file], () => text),
      { name: 'AssertionError' },
      file
    )
  }

  const ordinary = ['docs/ai/framework/README.md']

  assert.deepEqual(
    reviewRevisionInputs(ordinary, () => assert.fail('unrelated body read')),
    ordinary
  )
})

test('10. Cross-push reuse - fallback decisions reject unrelated identities even for inert paths', () => {
  const { scope, history } = fixture(['.gitignore'])

  for (const prior of [
    undefined,
    identity,
    { ...before, repository: 'another' },
    { ...before, base: identity.head },
    { ...before, head: identity.head },
    { ...before, run: identity.run }
  ]) {
    const { impact } = planRevision(scope, { ...history, identity: prior })

    assert.deepEqual(impact.checks, {})
    assert.deepEqual(impact.guards, [])
    assert.deepEqual(impact.reused, [])
    assert.equal(impact.bundle, undefined)
  }
})

test('10. Cross-push reuse - nested fixtures select the registered parent and supervisors expire their own workspace', async () => {
  const { repositoryFiles, testInventory } =
    await import('../ci/cadence-inventory.mjs')
  const { reviewSourceTests, sourceBoundaryPlan } =
    await import('../ci/source-test-boundary.mjs')
  const entries = testInventory(repositoryFiles())
  const nested = entries.filter((e) => e.via && e.pullRequest !== 'none')
  const wrappers = [
    'apps/asyra-fieldscope/scripts/supervise-tests.py',
    'apps/asyra-sim/scripts/supervise-tests.py'
  ]

  assert.ok(nested.length)
  const paths = [
    ...new Set([...all, ...nested.map((e) => e.file), ...wrappers])
  ]
  const { scope, history } = fixture(paths, paths)

  for (const { file, via } of nested) {
    const current = {
      ...history,
      changes: [file],
      modified: [file],
      testReview: { ...scope.testReview, identity: before }
    }
    const delta = revisionMap(current)

    assert.ok(delta, file)
    const review = sourceBoundaryPlan(
      scope,
      entries,
      current,
      history.environment
    )

    assert.deepEqual(review.roots, [via], file)
    const result = reviewSourceTests(entries, {
      ...review,
      sources: new Map(
        nested.flatMap((e) => [
          [e.file, ''],
          [e.via, '']
        ])
      )
    })

    assert.deepEqual(result.violations, [], file)
    assert.deepEqual(result.reviewedTests, [file], file)
    const check = {
      ...scope.testReview,
      files: result.reviewedTests,
      from: before
    }
    const { impact } = planRevision(
      { ...scope, testReview: check },
      current,
      undefined,
      delta
    )

    assert.deepEqual(impact.checks.repositoryScripts?.files, [via], file)
    assert.equal(impact.reused.length, scope.workspaceMatrix.length, file)
    check.files = []
    assert.equal(
      planRevision({ ...scope, testReview: check }, current, undefined, delta)
        .impact.checks.repositoryScripts,
      undefined
    )
  }

  for (const file of wrappers) {
    const run = (changes) => {
      const current = { ...history, changes, modified: changes }
      const delta = revisionMap(current)

      assert.ok(delta, file)
      const testReview = {
        ...scope.testReview,
        inputs: [file],
        files: changes.filter((f) => f !== file)
      }
      const { impact } = planRevision(
        { ...scope, testReview },
        current,
        undefined,
        delta
      )

      assert.deepEqual(
        impact.checks.repositoryScripts.files,
        delta.executionPlan.checks.repositoryScripts.tests
      )
      const pending = scope.workspaceMatrix.filter(
        (w) => !impact.reused.includes(w.name)
      )

      assert.deepEqual(
        pending.map((w) => w.directory),
        [file.split('/scripts/')[0]]
      )
      assert.equal(impact.groups[pending[0].name], undefined)
    }

    run([file])
    if (file.startsWith('apps/asyra-sim/')) {
      run([file, sim])
    }
  }
})

test('10. Cross-push reuse - reverting a checked file narrows the receipt without replaying untouched files', async () => {
  const { executeCheck } = await import('../run-ci-checks.mjs')
  const { validReceipt } = await import('../ci/check-receipts.cjs')
  const source = 'apps/asyra-design/src/index.tsx'
  const document = 'docs/ai/framework/README.md'

  for (const file of [source, document]) {
    const current = [sim, utils]
    const { scope, run, history } = fixture([file], current, [...current, file])

    scope.checkHistory = run()
    for (const name of ['lint', 'naming']) {
      const selected = scope.executionPlan.checks[name]

      assert.equal(selected.mode, 'files')
      assert.equal(
        scope.checkHistory.impact.checks[name]?.kind,
        'reuse',
        file + ' ' + name
      )
      let invoked = 0
      const report = await executeCheck(
        scope.executionPlan,
        name,
        {
          identity,
          relationshipMapDigest: scope.relationshipMapDigest,

          [name]: () => {
            invoked++
          }
        },
        scope,
        history.environment
      )

      assert.equal(invoked, 0)
      assert.deepEqual(report.checks[name].executedFiles, selected.inputs)
      assert.equal(validReceipt(scope, identity, report, name), true)
      assert.equal(
        run({
          checks: {
            ...history.checks,
            [name]: { ...history.checks[name], executedFiles: [] }
          }
        }).impact.checks[name],
        undefined
      )
    }
  }

  const { impact } = fixture(
    [source, sim],
    [sim, utils],
    [source, sim, utils]
  ).run()

  assert.deepEqual(impact.checks.lint.files, [sim])
  assert.deepEqual(impact.checks.naming.files, [sim])
  const full = fixture([source], all, [...all, source]).run().impact

  assert.deepEqual(full.checks.lint.files, [source])
  assert.deepEqual(full.dependencyWork.files, [source])
})

test('10. Cross-push reuse - a reverted test cannot replace a remaining group or mask a sibling edit', async () => {
  const { workspaceProof } = await import('../ci/workspace-reuse.cjs')

  for (const [keep, drop] of [
    [sim, sim.replace('app-environment', 'bootstrap')],
    [field, field.replace('crop-detail', 'crop-layout')],
    [utils, utils.replace('number', 'setter')],
    [design, 'apps/asyra-design/__tests__/current-feature-contracts.test.mjs']
  ]) {
    const { scope, run } = fixture([drop], [keep], [keep, drop])
    const [row] = scope.workspaceMatrix

    scope.checkHistory = run()
    const { impact } = scope.checkHistory

    assert.deepEqual(impact.reused, [row.name], drop)
    assert.equal(impact.groups[row.name], undefined)
    assert.deepEqual(impact.schedule.jobs, [])
    const proof = workspaceProof(scope, [], null, scope.testReview.environment)

    assert.deepEqual(proof.results[0].contract, row)
    assert.equal(proof.results[0].origin, before.run)
    assert.deepEqual(run({ modified: [] }).impact.reused, [])
    assert.deepEqual(run({ deleted: [drop] }).impact.reused, [])
    scope.testReview.files = []
    assert.deepEqual(run().impact.reused, [])
    const both = fixture([keep, drop], [keep], [keep, drop]).run().impact

    assert.deepEqual(both.reused, [])
    assert.deepEqual(
      both.groups[row.name]?.selection.inputs ?? row.testSelection.inputs,
      row.testSelection.inputs,
      keep
    )
  }
})
