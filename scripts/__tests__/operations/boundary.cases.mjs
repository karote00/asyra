import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceBoundary } from '../../ci/operations/boundary.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { testIndex } from '../../ci/operations/test-index.mjs'

const leaf = 'apps/example/__tests__/click.test.mjs'
const entry = 'scripts/__tests__/worker.test.mjs'
const tree = {
  [leaf]: "import test from 'node:test'",
  [entry]: "import test from 'node:test'; import '../../" + leaf + "'"
}
const policy = {
  browser: {},
  workspaces: { daily: [], manual: {} },
  browserChecks: { localTests: [], supportFiles: [] },
  repository: { release: [], ownerOnly: [] },
  supervised: {}
}

test('tree-local discovery prevents reads and transitive source use on promotion to browser', () => {
  const snapshot = {
    policy,
    discovery: { [leaf]: {} },
    isolated: {},
    journeys: {}
  }
  const forbidden = sourceBoundary(snapshot)

  assert.ok(forbidden(leaf))
  assert.ok(!sourceBoundary({ ...snapshot, discovery: {} })(leaf))
  const index = testIndex({
    ...snapshot,
    files: Object.keys(tree),

    read(file) {
      assert.notEqual(file, leaf)

      return tree[file]
    }
  })

  assert.throws(() => index.declaration(entry))
  assert.throws(
    () =>
      operationGraph({
        files: Object.keys(tree),
        forbidden,
        declarations: [
          {
            id: 'contract',
            owner: 'sample',
            events: ['pr'],
            runner: 'contract',
            args: ['unit'],
            inputs: [leaf]
          }
        ]
      }),
    /Forbidden/
  )
})
test('manual, browser, production and profile fixtures cannot leak through a supporting file', () => {
  const forbidden = sourceBoundary({ policy, discovery: {} })

  for (const file of [
    'apps/a/e2e/fixtures/input.png',
    'apps/a/scripts/run-e2e-catalog.mjs',
    'apps/a/scripts/verify-browser.mjs',
    'apps/a/scripts/browser-reports.mjs',
    'apps/a/scripts/e2e-ci-groups.mjs',
    'apps/asyra-bim/scripts/modeling-cases.mjs',
    'scripts/__tests__/browser-commands.cases.mjs',
    'packages/render-engine-pixi/vitest.browser.config.ts',
    'scripts/ci/run-scheduled-browser.mjs',
    'scripts/ci/browser-work.mjs',
    'scripts/ci/browser-candidate.mjs',
    'scripts/ci/browser-commands.mjs',
    'scripts/local-browser-validation.mjs',
    'scripts/local-validation-runner.mjs',
    'scripts/ci/local-workspace-builds.mjs',
    'scripts/ci/acceptance/local.mjs',
    'scripts/__tests__/operations/browser-delivery.cases.mjs',
    'apps/x/a.manual.test.ts',
    'apps/x/a.profile.test.ts',
    'apps/x/__tests__/framework-production-bundle.test.mjs',
    'scripts/ci/e2e/check-browser-sources.mjs',
    '@playwright/test'
  ]) {
    assert.ok(forbidden(file), file)
  }

  for (const file of [
    'packages/utils/src/helpers/browser-drag-phase.ts',
    'packages/utils/src/helpers/__tests__/browser-drag-phase.test.ts',
    'apps/asyra-bim/src/common-apis/modeling-gesture.ts'
  ]) {
    assert.ok(!forbidden(file), file)
  }
})

test('the checkout owner and the isolated source planner agree on browser fixtures, support and opt-in contracts', async () => {
  const { forbiddenSource, browserSource } =
    await import('../../ci/operations/checkout-boundary.mjs')

  for (const file of [
    'apps/x/e2e/fixtures/image.png',
    'apps/asyra-quake/performance.config.ts',
    'scripts/ci/run-browser-discovery.mjs',
    'scripts/ci/browser-contracts.config.mjs'
  ]) {
    assert.equal(forbiddenSource(file), true, file)
    assert.equal(browserSource(file), true, file)
  }

  for (const file of [
    'apps/x/opt-in.manual.test.ts',
    'apps/x/heavy.profile.test.ts',
    'apps/asyra-design/server/__tests__/native-registration.manual.test.ts'
  ]) {
    assert.equal(forbiddenSource(file), true, file)
    assert.equal(browserSource(file), false, file)
  }

  assert.ok(!forbiddenSource('apps/x/src/ordinary.ts'))
})
