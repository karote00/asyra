import { gitFixture } from '../../ci/execution/fixture-git.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'

const fixtureTests = [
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
