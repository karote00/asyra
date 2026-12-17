import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import ts from 'typescript'

if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
  throw new Error('Browser contracts require an explicit browser run')
}

import './browser-workflow.cases.mjs'
import './browser-commands.cases.mjs'

const readText = (file) => readFileSync(file, 'utf8')

const readJSON = (file) => JSON.parse(readText(file))

test('standard manifest E2E owners use the runner Chrome in CI and locally', () => {
  const workflow = readText('.github/workflows/main.yml')

  assert.doesNotMatch(workflow, /playwright install --with-deps chromium/)
  const workspaceRunner = readText('scripts/ci/run-browser-workspace.mjs')

  assert.match(workspaceRunner, /PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath/)
  assert.match(workspaceRunner, /reportReadSuccessfully = false/)
  const source = ts.createSourceFile(
    'run-browser-workspace.mjs',
    workspaceRunner,
    ts.ScriptTarget.Latest,
    true
  )
  const cleanupBlocks = []

  const visit = (node) => {
    if (
      ts.isTryStatement(node) &&
      node.finallyBlock?.getText(source).includes('reportReadSuccessfully')
    ) {
      cleanupBlocks.push(node.finallyBlock.getText(source))
    }

    ts.forEachChild(node, visit)
  }

  visit(source)
  assert.equal(cleanupBlocks.length, 1)
  for (const reportReadSuccessfully of [true, false]) {
    const removed = []
    const diagnostics = []

    runInNewContext(cleanupBlocks[0], {
      reportReadSuccessfully,
      reportPath: 'report.json',
      fs: { rmSync: (file, options) => removed.push([file, options.force]) },
      console: { error: (message) => diagnostics.push(message) }
    })

    assert.deepEqual(
      removed,
      reportReadSuccessfully ? [['report.json', true]] : []
    )
    assert.deepEqual(
      diagnostics,
      reportReadSuccessfully
        ? []
        : ['Preserving failed Playwright report: report.json']
    )
  }

  assert.match(workspaceRunner, /Preserving failed Playwright report/)
  assert.doesNotMatch(workspaceRunner, /PLAYWRIGHT_JSON_OUTPUT_NAME/)
  const workspaces = [
    ['apps/asyra-framework-site', 'test:e2e:ci'],
    ['apps/asyra-sim', 'test:e2e:ci'],
    ['apps/asyra-fieldscope', 'test:e2e:ci'],
    ['apps/starter-app', 'test:e2e:ci']
  ]

  for (const [directory, task] of workspaces) {
    const manifest = readJSON(`${directory}/package.json`)
    const config = readText(`${directory}/playwright.config.ts`)

    assert.ok(manifest.scripts[task], `${directory} must expose ${task}`)
    assert.match(config, /channel:\s*'chrome'/, directory)
  }
})

test('Sim CI browser owner uses the bounded documented group runner', () => {
  const sim = readJSON('apps/asyra-sim/package.json')
  const config = readText('apps/asyra-sim/playwright.config.ts')
  const groups = readText('apps/asyra-sim/scripts/e2e-ci-groups.mjs')
  const runner = readText('apps/asyra-sim/scripts/run-e2e-ci.mjs')
  const strategy = readText(
    'docs/ai/apps/asyra-sim/validation/TEST_STRATEGY.md'
  )

  assert.equal(
    sim.scripts['test:e2e:ci'],
    'APP_URL=http://127.0.0.1:5174 node scripts/run-e2e-ci.mjs'
  )
  assert.match(config, /globalTimeout:\s*180_000/)
  assert.match(groups, /CI_E2E_GROUPS/)
  assert.match(groups, /collectBrowserSpecFiles/)
  assert.match(groups, /mergePlaywrightReports/)
  assert.match(runner, /CI_E2E_GROUPS/)
  assert.match(runner, /PLAYWRIGHT_JSON_OUTPUT_FILE/)
  assert.match(runner, /process\.env\.RUNNER_TEMP/)
  assert.match(runner, /for \(const group of selectedGroups\)/)
  assert.match(runner, /selectBrowserGroups\(process\.argv\.slice\(2\)\)/)
  assert.match(runner, /groupFailures\.push/)
  assert.doesNotMatch(runner, /if \(groupFailures\.length\) break/)
  assert.match(
    strategy,
    /standard CI browser owner runs the complete Playwright inventory in six/
  )
})

test('render timing limits are observations while deterministic work stays blocking', () => {
  const render = readText(
    'apps/asyra-design/e2e/render-delta-performance.spec.ts'
  )
  const contracts = readText('apps/asyra-design/e2e/render-contracts.mjs')
  const mechanical = readText(
    'apps/asyra-sim/e2e/__tests__/mechanical-review.spec.ts'
  )

  assert.ok(
    !/PHASE_BUDGETS|CRITICAL_PATH_P95_BUDGET_MS|expectPhaseWithinBudget\(/.test(
      render
    ),
    'render timings must not use absolute phase budgets as blockers'
  )
  assert.ok(
    !/strategyGeometryFirstSampleMs\)[\s\S]{0,100}toBeLessThanOrEqual/.test(
      render
    ),
    'first sample timing must remain observational'
  )
  assert.match(render, /RENDER_DELTA_TIMING_OBSERVATION/)
  assert.match(render, /assertRenderDeltaContracts\(summary, SAMPLE_FRAMES\)/)
  assert.match(contracts, /summary\.fullRehydrateCallsDuringDelta, 0/)
  assert.match(contracts, /summary\.renderSnapshotDeltaApplies, sampleFrames/)
  assert.match(
    contracts,
    /summary\.elementSaveCallsDuringDelta <= sampleFrames/
  )
  assert.match(
    contracts,
    /summary\.computedSnapshotCallsDuringDelta <= sampleFrames \+ 1/
  )
  assert.match(contracts, /summary\.strategyGeometrySteadyState\.count/)
  assert.match(render, /geometryStrategyCount\)\.toBe\(0\)/)
  assert.doesNotMatch(mechanical, /metrics\.p95Ms\)\.toBeLessThan\(100\)/)
  assert.match(mechanical, /frame-timing\.json/)
})

test('Site browser checks use the deployment target', () => {
  const sitePlaywright = readText(
    'apps/asyra-framework-site/playwright.config.ts'
  )

  assert.match(sitePlaywright, /new URL\(process\.env\.SITE_URL/)
})
test('product browser verification has no Inspector readers or writers', () => {
  for (const file of [
    'scripts/ci/design-journeys.mjs',
    'scripts/run-e2e.sh',
    'scripts/run-collaboration-e2e.sh',
    'apps/asyra-fieldscope/scripts/e2e-ci-groups.mjs',
    'apps/asyra-fieldscope/scripts/run-e2e-ci.mjs',
    'apps/asyra-fieldscope/playwright.config.ts',
    'scripts/ci/e2e/run-schedule.mjs',
    'scripts/ci/run-browser-workspace.mjs'
  ]) {
    assert.equal(
      /tools\/flow-inspector|\.flow\.json|FLOW_OBSERVATION|flow-contracts/.test(
        readText(file)
      ),
      false,
      file
    )
  }
})
