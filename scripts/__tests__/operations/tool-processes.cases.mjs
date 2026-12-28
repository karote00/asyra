import { cases as evaluationCases } from '../../agent-evals/catalog.mjs'
import {
  guidedReplays,
  guidanceVariants
} from '../../agent-evals/__tests__/guidance-replays.mjs'
import { evaluationFixture } from '../../ci/execution/evaluation-fixture.mjs'
import { consumerFixture } from '../../ci/execution/consumer-fixture.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'

function prepare(
  t,
  file,
  inventory = workingSource(),
  graph = sourceOperations(inventory)
) {
  const op = graph.operation('test:' + file)
  const parent = testFolder(t)
  const source = inventory.select(op)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  let tool

  if (op.tools.length) {
    const [{ material }] = registry.resources(op)

    inventory.select(material)
    tool = toolStore({
      parent,
      source,
      cache: path.resolve('.yarn/cache')
    }).prepare(material)
  }

  const result = isolatedNode(op, source, parent, tool)

  assert.ok(
    result.events.find((e) => e.type === 'summary')?.success,
    JSON.stringify(result.broker?.denied.slice(0, 2)) +
      ' ' +
      result.stderr.slice(0, 960)
  )
  const report = verifyNode(op, result, tool)

  return { file, op, source, tool, result, report, parent }
}

test('contributor guidance runs with current App, skill and workflow inputs in isolation', (t) => {
  const { op, report } = prepare(t, 'scripts/__tests__/agent-guidance.test.mjs')

  // verifyNode already proves every registered case passed exactly once.
  // Preserve the required coverage by name without capping future additions.
  const passed = new Set(report.cases.map(({ name }) => name))

  for (const title of [
    'task and command entries reach the responsible workflow and shared evidence contract',
    'specialist instructions link to the governing decision before resuming or claiming completion',
    'Framework entry points verify scoped commands and distinguish the three Feature lifecycles',
    'transaction and audit guidance distinguish policy decisions from repair permission',
    'FieldScope commands distinguish local development, grouped browser checks and delivery',
    'guidance controls accept equivalent obligations and reject inverted or missing decisions',
    'local section links and workspace commands resolve at their owners',
    'each workspace App has a local route from the shared App index',
    'each active framework rule has one direct route and no stale entry',
    'the shared diagnostics guide checks authority before replacing a service',
    'specialist routes reach the governing failure and compatibility decisions',
    'schema guidance distinguishes rejected writes from recoverable load values',
    'entry and handoff routes retain delivery blockers and evidence owners',
    'documentation checks retain required references and agreement across consumers',
    'general workflows discover the target App without a fixed product or index service',
    'delivery guidance retains the shared hook and target rules when resuming',
    'entry guidance routes worktrees to local setup before validation',
    'Design standalone instructions use scripts provided by the generated project',
    'Design service setup preserves existing local configuration',
    'Codex discovers the repository skills from the documented checkout paths',
    'visual review examples use maintained workspace commands and explicit specs',
    'active guidance links to current local instructions and leaves room for App rules'
  ]) {
    assert.ok(passed.has(title), title)
  }

  for (const file of [
    'AGENTS.md',
    'docs/ai/workflows/git-commit-push-policy.md',
    'docs/ai/workflows/README.md',
    'docs/ai/workflows/agent-task.md',
    'docs/ai/workflows/docs.md',
    'docs/ai/workflows/refactor.md',
    'docs/ai/framework/WORKFLOW.md',
    'docs/ai/framework/rules/bounded-task-scope-and-closure.md',
    'docs/ai/framework/rules/task-iteration-replan.md',
    'docs/ai/framework/rules/no-unrequested-compatibility.md',
    'docs/ai/framework/GETTING_STARTED.md',
    'docs/ai/framework/README.md',
    'docs/ai/framework/packages/feature-system.md',
    'docs/ai/framework/REQUEST_ROUTING.md',
    'docs/ai/apps/asyra-fieldscope/WORKFLOW.md',
    'docs/ai/framework/rules/data-flow-and-transactions.md',
    'packages/feature-system/package.json',
    'apps/asyra-fieldscope/package.json',
    'docs/ai/apps/README.md',
    'docs/ai/workflows/feature.md',
    'apps/asyra-design/AGENTS.md',
    'create-app/asyra-design/template/docs/development.md',
    'create-app/asyra-design/template/README.md',
    'create-app/asyra-design/README.md',
    'apps/asyra-design/README.md',
    'docs/ai/tools/agent-evals/README.md',
    '.agents/skills/docs-contract-sync/SKILL.md'
  ]) {
    assert.ok(op.inputs.includes(file), file)
    assert.ok(report.reads.includes(file), file)
  }

  assert.ok(
    !op.inputs.some(
      (file) =>
        file.startsWith('apps/asyra-design/src/') || file.includes('/e2e/')
    )
  )
})

test('dependency consumers exercise source maps and quoted arguments without a general shell', (t) => {
  const { result, op, tool, report } = prepare(
    t,
    'scripts/__tests__/dependency-consumers.test.mjs'
  )

  assert.equal(report.cases.length, 2)
  assert.deepEqual(
    report.launches.filter((p) => p.probe).map((p) => p.probe),
    ['consumer-quote']
  )
  const tamper = structuredClone(result)

  tamper.broker.finished.pop()
  assert.throws(() => verifyNode(op, tamper, tool))
})

test('consumer probes reject shell expansion, replacement Git options and repository checkout access', () => {
  const prepare = consumerFixture()
  const cwd = process.cwd()

  assert.throws(() =>
    prepare('consumer-quote', {
      file: '/bin/sh',
      args: ['-c', 'node --test'],
      method: 'spawn',
      options: { cwd, stdio: ['pipe', 'pipe', 'pipe'] }
    })
  )
  assert.throws(() =>
    prepare('consumer-init', {
      file: 'git',
      args: ['init', '-q'],
      method: 'execFileSync',
      cwd
    })
  )
  assert.throws(() =>
    prepare('consumer-diff', {
      file: 'git',
      args: ['diff', '--ext-diff'],
      method: 'spawn',
      options: { cwd }
    })
  )
})

test('Agent evaluation preserves real CLI outcomes and isolates its generated candidate tests and oracles', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const suites = graph
    .consumers('scripts/agent-evals/engine.mjs')
    .filter((id) => id.startsWith('test:scripts/agent-evals/'))
  const inputs = new Set()
  let cases = 0
  let launches = 0
  let timeouts = 0
  let commands = 0

  for (const id of suites) {
    const { op, tool, result, report } = prepare(
      t,
      id.slice(5),
      inventory,
      graph
    )

    cases += report.cases.length
    launches += report.launches.length
    commands += result.broker.commands.length
    for (const c of result.broker.commands) {
      timeouts += c.actions.filter(
        (item) => item.outcome === 'ETIMEDOUT'
      ).length
    }

    for (const file of op.inputs) {
      inputs.add(file)
    }

    const changed = structuredClone(result)

    changed.broker.commands.find((c) => c.actions.length > 1).actions.pop()
    assert.throws(() => verifyNode(op, changed, tool))
  }

  assert.equal(cases, 66)
  assert.equal(commands, 405)
  assert.equal(launches, 414 + 4 * suites.length)
  assert.equal(timeouts, 2)
  for (const f of [
    'AGENTS.md',
    'docs/ai/workflows/agent-task.md',
    'scripts/agent-evals/cli.mjs',
    'scripts/agent-evals/__tests__/behavior-oracle.mjs',
    'docs/ai/workflows/feature.md',
    'docs/ai/apps/README.md',
    '.agents/skills/app-visual-review-sync/SKILL.md'
  ]) {
    assert.ok(inputs.has(f), f)
  }
})

test('evaluation cannot redirect the workspace to the repository or expand to other commands', async () => {
  const run = evaluationFixture()
  const options = { cwd: process.cwd(), encoding: 'utf8' }
  const file = process.execPath
  const method = 'spawnSync'

  assert.throws(() => run({ method, file, args: ['--test'], options }))
  assert.throws(() => run({ method, file: 'git', args: ['status'], options }))
  await assert.rejects(
    run({
      method,
      file,
      args: [path.resolve('scripts/agent-evals/cli.mjs'), 'list', '--run'],
      options
    })
  )
})

test('an evaluation reference schedules the consuming cases and shared runner edits cover the catalog', () => {
  const graph = sourceOperations(workingSource())

  const suites = (path) =>
    graph
      .consumers(path)
      .filter((id) => id.startsWith('test:scripts/agent-evals/'))
      .sort()

  const shared = suites('scripts/agent-evals/engine.mjs')
  const local = suites('docs/ai/workflows/local-affected-validation.md')

  const review = 'test:scripts/agent-evals/__tests__/refactor-review.test.mjs'

  assert.deepEqual(suites('docs/ai/workflows/runtime-refactor.md'), [review])
  assert.deepEqual(local, [
    review,
    'test:scripts/agent-evals/__tests__/validation-integrity.test.mjs'
  ])
  assert.deepEqual(suites('docs/ai/framework/rules/task-iteration-replan.md'), [
    'test:scripts/agent-evals/__tests__/failure-replanning.test.mjs'
  ])
  assert.deepEqual(suites('docs/ai/framework/rules/composability-review.md'), [
    'test:scripts/agent-evals/__tests__/accepted-behavior-preservation.test.mjs'
  ])
  // Keep the evaluator's own regression checks on affected changes only.
  for (const id of shared) {
    assert.deepEqual(graph.operation(id).events, ['local', 'main', 'pr'], id)
  }

  const registrations = shared.flatMap((id) =>
    graph.operation(id).cases.map((row) => row.title)
  )

  for (const { id, references } of evaluationCases) {
    const title =
      id +
      ': real baseline, correction, pending semantic review, and retained report'
    const owners = shared.filter((key) =>
      graph.operation(key).cases.some((row) => row.title === title)
    )

    assert.equal(owners.length, 1, id)
    for (const ref of references) {
      assert.ok(suites(ref).includes(owners[0]), id + ' - ' + ref)
    }
  }

  for (const id of Object.keys(guidedReplays)) {
    assert.ok(
      registrations.includes(id + ': reject a plausible but incorrect handoff')
    )
  }

  for (const [id] of guidanceVariants) {
    assert.ok(
      registrations.includes(
        id + ': distinguish equivalent answers from disguised failures'
      )
    )
  }

  assert.ok(shared.length > local.length)
  assert.deepEqual(suites('scripts/agent-evals/catalog.mjs'), shared)
})
