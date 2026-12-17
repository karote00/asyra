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
    'scripts/ci/design-journeys.mjs',
    'scripts/run-e2e.sh',
    'scripts/run-collaboration-e2e.sh',
    'apps/asyra-fieldscope/scripts/e2e-ci-groups.mjs',
    'apps/asyra-fieldscope/scripts/run-e2e-ci.mjs',
    'apps/asyra-fieldscope/playwright.config.ts',
    'scripts/run-ci-checks.mjs'
  ]) {
    assert.equal(
      /tools\/flow-inspector|\.flow\.json|FLOW_OBSERVATION|flow-contracts/.test(
        read(file)
      ),
      false,
      file
    )
  }
})

test('project commands, owner verification and contributor workflows have no dormant tool handoffs', () => {
  const roles = 'docs/ai/workflows/multi-agent-templates/agents/'
  const inputs = readdirSync(roles)
    .filter((file) => file.endsWith('.toml'))
    .map((file) => roles + file)
  const result = plan(inputs, 'change')

  assert.deepEqual(result.unknownPaths, [])
  assert.ok(
    result.executionPlan.checks.repositoryScripts.tests.includes(
      'scripts/__tests__/task-context.test.mjs'
    )
  )
  for (const file of [
    ...inputs,
    'package.json',
    'apps/asyra-framework-site/package.json',
    'apps/asyra-design/package.json',
    'apps/asyra-design/__tests__/test-entrypoints.test.mjs',
    'apps/asyra-bim/scripts/verify-app.mjs',
    'apps/asyra-bim/scripts/verify-creation.mjs',
    'apps/asyra-bim/scripts/verify-geometry.mjs',
    'fixtures/canvas/verify.mjs',
    'AGENTS.md',
    '.github/pull_request_template.md',
    ...readdirSync('docs/ai/workflows')
      .filter((name) => name.endsWith('.md'))
      .map((name) => 'docs/ai/workflows/' + name)
  ]) {
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /flow[-_ ]?inspector|inspector[-_ ]flow|conversation-scope\.mjs|verify-conversation\.mjs|plan-flow-documents/i,
      file
    )
  }
})

test('workspace-wide test and build shortcuts cannot start standalone development tools', () => {
  const commands = [
    'generate-crdt-7076-document.mjs',
    'native-client-admission.mjs'
  ]

  assert.deepEqual(
    readdirSync('apps/asyra-design/scripts')
      .filter((file) => file.endsWith('.mjs'))
      .sort(),
    commands,
    'Assign any new command to its owning checks before adding it here'
  )
  for (const command of commands) {
    const selected = plan(['apps/asyra-design/scripts/' + command], 'change')

    assert.deepEqual(
      selected.workspaceMatrix.map((w) => w.name),
      ['@asyra/asyra-design']
    )
    assert.notEqual(
      selected.workspaceMatrix[0].testSelection.mode,
      'not-selected'
    )
    assert.equal(selected.workspaceMatrix[0].e2eSelection.mode, 'not-selected')
  }

  const pkg = JSON.parse(read('package.json'))

  assert.ok(!pkg.workspaces.includes('tools/*'))
  assert.ok(
    !Object.keys(JSON.parse(read('turbo.json')).tasks).some((task) =>
      task.includes('flow-inspector')
    )
  )
  for (const name of ['verify-app', 'verify-creation', 'verify-geometry']) {
    const script = read('apps/asyra-bim/scripts/' + name + '.mjs')

    assert.match(script, /process.exitCode/)
    assert.ok(
      script.indexOf('fs.rmSync(') >= 0 &&
        script.indexOf('fs.rmSync(') < script.indexOf('spawnSync('),
      name + ' must discard stale reports before invoking its runner'
    )
    assert.match(script, /fingerprint\(\)/)
    assert.doesNotMatch(script, /store\.update|openProject\(/)
  }

  const canvas = read('fixtures/canvas/verify.mjs')

  for (const suite of ['consumer', 'mixed-workspaces', 'customization']) {
    assert.ok(canvas.includes('/' + suite + '.test.mjs'))
  }
})

test('retiring detached tools and manual verification commands does not widen product validation', () => {
  const pkg = JSON.parse(read('package.json'))
  const root = { ...pkg, workspaces: ['apps/*', 'packages/*'] }

  const scope = (before, after) =>
    classifyChanges(
      ['package.json'],
      manifests,
      manifests,
      undefined,
      undefined,
      undefined,
      undefined,
      { inputChanges: { baseRoot: before, headRoot: after } }
    )

  const retired = scope(
    { ...root, workspaces: [...root.workspaces, 'tools/*'] },
    root
  )

  assert.deepEqual(
    retired.workspaceMatrix.map((w) => w.name),
    []
  )
  assert.ok(
    scope({ ...root, workspaces: [...root.workspaces, 'sdk/*'] }, root)
      .workspaceMatrix.length
  )
  const base = structuredClone(manifests)
  const app = base.get('@asyra/asyra-design')

  app.manifest.scripts['verify:manual'] = 'node standalone.mjs'
  const paths = [
    app.directory + '/package.json',
    'apps/asyra-bim/scripts/verify-geometry.mjs',
    'fixtures/canvas/verify.mjs'
  ]
  const checks = classifyChanges(paths, manifests, base)

  assert.deepEqual(checks.unknownPaths, [])
  assert.deepEqual(
    checks.workspaceMatrix.map((w) => w.name),
    []
  )
  assert.ok(
    checks.executionPlan.checks.repositoryScripts.tests.includes(
      'scripts/__tests__/ci-independence.test.mjs'
    )
  )
  app.manifest.scripts.build = 'yarn verify:manual'
  assert.ok(classifyChanges(paths, manifests, base).workspaceMatrix.length)
})

test('Design browser journeys require a complete independent selector for each case', async () => {
  const { readJourneys } = await import('../ci/design-journeys.mjs')
  const input = JSON.parse(read('scripts/ci/design-journeys.json'))
  const entries = readJourneys(input)
  const [file] = Object.keys(input)
  const [row] = input[file]

  assert.ok(entries.length > 0)
  for (const invalid of [
    {},
    { [file]: [] },
    { [file]: [row, row] },
    { 'outside.spec.ts': [row] },
    ...Object.keys(row).map((key) => ({ [file]: [{ ...row, [key]: null }] }))
  ]) {
    assert.throws(() => readJourneys(invalid))
  }
})
