import { gitFixture } from '../../ci/execution/fixture-git.mjs'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import path from 'node:path'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'

const fixtureTests = [
  'agent-safety-hook',
  'task-context',
  'framework-release-artifacts',
  'release-sdk',
  'framework-release-publisher',
  'release-guidance-squash',
  'release-guidance',
  'release-update-guidance'
]

test('release fixtures never execute publication commands and only create Git history in isolated fixture roots', (t) => {
  const parent = testFolder(t)
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const resources = resourceIndex({ ...inventory, platform: process.platform })
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    source,
    parent,
    cache: path.resolve('.yarn/cache')
  })

  for (const name of fixtureTests) {
    const prefix =
      name === 'release-update-guidance' ? 'scripts/docs/' : 'scripts/'
    const op = graph.operation(
      'test:' + prefix + '__tests__/' + name + '.test.mjs'
    )
    const [{ material } = {}] = resources.resources(op)

    if (material) {
      inventory.select(material)
    }

    inventory.select(op)
    const tools = material ? store.prepare(material) : undefined

    if (name === 'agent-safety-hook') {
      assert.ok(op.inputs.includes('scripts/agent-safety-hook.mjs'))
      assert.deepEqual(op.scratch, ['tmp'])
      assert.ok(op.calls.every((call) => call.method === 'execFileSync'))
    }

    const result = isolatedNode(op, source, parent, tools)

    assert.equal(
      result.events.find((e) => e.type === 'summary')?.success,
      true,
      name +
        ' ' +
        JSON.stringify(result.broker?.denied) +
        ' ' +
        result.stderr.slice(0, 780)
    )
    const report = verifyNode(op, result, tools)

    if (['release-sdk', 'framework-release-artifacts'].includes(name)) {
      assert.equal(report.launches.length, 1)
    } else {
      assert.equal(report.launches[1].runner, 'fixture-broker')
      const commands = report.launches.slice(2)

      assert.ok(commands.length > 0 && commands.every((e) => e.probe === 'git'))
      if (name === 'agent-safety-hook') {
        assert.equal(commands.length, 175)
        assert.equal(
          result.broker.commands.filter((e) => e.action === 'worktree').length,
          8
        )
      }

      if (name === 'task-context') {
        assert.equal(commands.length, 40)
        assert.deepEqual(
          result.broker.commands
            .filter((e) => e.status !== 0)
            .map((e) => e.action),
          ['merge-base', 'show']
        )
      }

      const changed = structuredClone(result)

      changed.broker.commands.pop()
      assert.throws(() => verifyNode(op, changed, tools))
    }

    t.diagnostic(
      name +
        ' - ' +
        report.cases.length +
        ' cases, ' +
        report.launches.filter((p) => p.probe === 'git').length +
        ' Git operations'
    )
  }
})

test('Git fixture commands refuse host repositories, unexpected options and uninitialized worktrees', () => {
  const run = gitFixture({ init: 1, config: 1, add: 1 })

  const launch = (cwd, ...args) =>
    run({ file: 'git', method: 'execFileSync', cwd, args })

  assert.throws(() => launch(process.cwd(), 'init', '-q'))
  assert.throws(() => launch(process.cwd(), 'config', 'core.hooksPath', 'tmp'))
  assert.throws(() => launch(process.cwd(), 'add', '--all'))
  assert.throws(() => launch(process.cwd(), 'push'))
  const root = path.join(process.cwd(), 'tmp/release-guidance-uninitialized')

  assert.throws(() => launch(root, 'add', '.'))
})

test('a linked safety fixture can never add or remove the actual checkout', () => {
  const run = gitFixture({ worktree: 2 })

  for (const args of [
    [
      'worktree',
      'add',
      '-q',
      '-b',
      'codex/linked-feature',
      process.cwd(),
      'HEAD'
    ],
    ['worktree', 'remove', '--force', process.cwd()]
  ]) {
    assert.throws(() =>
      run({
        file: 'git',
        method: 'execFileSync',
        cwd: path.resolve('tmp/agent-safety-hook-123456'),
        args
      })
    )
  }
})

test('the safety CLI handles the event stream and rejects malformed, oversized and protected writes', () => {
  const hook = (input) =>
    JSON.parse(
      execFileSync(process.execPath, ['scripts/agent-safety-hook.mjs'], {
        input,
        encoding: 'utf8'
      })
    )

  const event = (command) =>
    JSON.stringify({
      cwd: process.cwd(),
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command }
    })

  for (const input of [
    '{',
    ' '.repeat(2 * 1024 * 1024 + 1),
    event('git push origin main')
  ]) {
    assert.equal(hook(input).hookSpecificOutput.permissionDecision, 'deny')
  }

  assert.deepEqual(hook(event('git status')), {})
})
