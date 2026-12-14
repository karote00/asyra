import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import yaml from 'js-yaml'
import { classifyChanges, readWorkspaceManifests } from '../ci-scope.mjs'

const read = (file) => readFileSync(file, 'utf8')

const manifests = readWorkspaceManifests(process.cwd())
const policy = JSON.parse(read('scripts/ci-relationships.json'))

const plan = (paths, cadence) =>
  classifyChanges(
    paths,
    manifests,
    manifests,
    new Map(),
    new Map(),
    undefined,
    undefined,
    { cadence }
  )

test('every delivery workflow is independent of Inspector collection and board approval', () => {
  for (const f of readdirSync('.github/workflows').filter((f) =>
    /\.ya?ml$/.test(f)
  )) {
    const source = read('.github/workflows/' + f)

    assert.equal(
      /flow[-_]inspector|current_flows|flow-observations|observation-files|flow_review|flow_ci_report/i.test(
        source
      ),
      false,
      f
    )
  }

  const jobs = yaml.load(read('.github/workflows/main.yml')).jobs

  for (const gate of [
    'validate',
    'e2e-tests',
    'collaboration-e2e-tests',
    'production-artifact-tests'
  ]) {
    assert.ok(jobs[gate])
  }

  for (const name of [
    'workspace-validation',
    'shared-validation',
    'design-e2e',
    'production-artifacts',
    'bim-landmarks'
  ]) {
    assert.ok(jobs.validate.needs.includes(name))
  }
})

test('ordinary and scheduled plans have no Inspector producer, admission or registry requirement', () => {
  for (const cadence of ['change', 'daily', 'weekly', 'full', 'release']) {
    const result = plan(['apps/asyra-design/src/main.tsx'], cadence)
    const checks = result.executionPlan.checks

    assert.ok(!Object.hasOwn(checks, 'controlPlane'))
    assert.ok(
      !Object.hasOwn(result.relationshipMap, 'flowInspectorValidationRequired')
    )
    assert.ok(!checks.e2e.selected.includes('flow-inspector-board'))
    assert.ok(
      !result.workspaceMatrix.some(
        (m) => m.directory === 'tools/flow-inspector'
      )
    )
    assert.ok(
      result.workspaceMatrix.some((m) => m.directory === 'apps/asyra-design')
    )
  }

  for (const file of policy.registeredScriptTests) {
    assert.doesNotMatch(file, /tools\/flow-inspector|plan-flow-documents/)
  }
})

test('Inspector-only changes cannot schedule product owners or affect product selection', () => {
  const data = [
    'docs/ai/framework/plans/example/stale.flow.json',
    'apps/asyra-fieldscope/flows/unknown.flow.json',
    'conversation-flow-inspector.config.json',
    'knowledge-flow-inspector.config.json',
    'apps/asyra-fieldscope/flow-inspector.config.json',
    'apps/asyra-design/playwright-functional-flow-contracts.json',
    'packages/preset/coverage-flow-contracts.json',
    'tools/flow-inspector/control-plane/current-flows.cjs'
  ]

  for (const file of data) {
    const only = plan([file], 'change')

    assert.deepEqual(only.unknownPaths, [], file)
    assert.deepEqual(only.workspaceMatrix, [], file)
    assert.deepEqual(only.executionPlan.checks.e2e.selected, [], file)
  }

  const product = 'apps/asyra-fieldscope/src/main.tsx'

  assert.deepEqual(
    plan([product, ...data], 'change').workspaceMatrix,
    plan([product], 'change').workspaceMatrix
  )
})

test('product browser verification has no Inspector readers or writers', () => {
  for (const file of [
    'scripts/run-e2e.sh',
    'scripts/run-collaboration-e2e.sh',
    'apps/asyra-fieldscope/scripts/e2e-ci-groups.mjs',
    'apps/asyra-fieldscope/scripts/run-e2e-ci.mjs',
    'apps/asyra-fieldscope/playwright.config.ts',
    'scripts/run-ci-checks.mjs'
  ]) {
    assert.equal(
      /tools\/flow-inspector|\.flow\.json|FLOW_OBSERVATION/.test(read(file)),
      false,
      file
    )
  }
})
