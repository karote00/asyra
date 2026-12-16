import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { buildStore } from '../../ci/execution/build-store.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { compileTypes } from '../../ci/execution/compiler.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { testFolder, workingSource } from './worker-fixture.mjs'

test('Design report and analysis commands never launch another test, build or CLI', (t) => {
  const inventory = workingSource()
  const parent = testFolder(t)
  const graph = sourceOperations(inventory)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const archive = buildStore()
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })

  const names = [
    'analysis',
    'assessment',
    'public-activity',
    'capture-reliability'
  ].map(
    (name) =>
      'test:apps/asyra-design/test-data/knowledge-evaluation/__tests__/' +
      name +
      '.test.mjs'
  )

  names.push(
    'test:apps/asyra-design/test-data/ai-drawing/__tests__/report-session.test.mjs'
  )
  for (const name of names) {
    const op = graph.operation(name)

    if (name.endsWith('/capture-reliability.test.mjs')) {
      assert.deepEqual(op.scratch, ['tmp'])
      assert.ok(
        op.inputs.includes(
          'apps/asyra-design/test-data/knowledge-evaluation/capture-source.mjs'
        )
      )
      continue
    }

    assert.deepEqual(op.calls, [], name)
    assert.ok(!op.inputs.some((file) => file.includes('capture-browser')))
    assert.ok(
      op.inputs.includes(
        name
          .slice(5)
          .replace(
            /__tests__\/.*$/,
            name.endsWith('report-session.test.mjs')
              ? 'taipei-101-report-session.mjs'
              : 'analyze.mjs'
          )
      )
    )
  }

  const done = []
  let cases = 0

  for (const id of graph.order(names)) {
    const operation = graph.operation(id)

    inventory.select(operation)
    const [{ material } = {}] = registry.resources(operation)

    if (material) {
      inventory.select(material)
    }

    const tool = material && store.prepare(material)

    if (operation.runner === 'build') {
      const item = { key: digest(operation), operation, tools: [tool.key] }

      compileTypes({ parent, source, tool, item, archive })
      continue
    }

    const result = isolatedNode(operation, source, parent, tool, archive)

    assert.equal(
      result.events.find((e) => e.type === 'summary')?.success,
      true,
      id +
        ' ' +
        JSON.stringify(
          result.events.filter((e) => e.type === 'denied').slice(0, 1)
        ) +
        result.stderr.slice(0, 960)
    )
    const proof = verifyNode(operation, result, tool)

    if (id.endsWith('/capture-reliability.test.mjs')) {
      assert.deepEqual(
        result.broker.commands.map((command) => command.action),
        ['init', 'add', 'ls-files', 'ls-files', 'ls-files', 'ls-files']
      )
      assert.equal(proof.launches.length, 8)
    } else if (id.endsWith('/public-activity.test.mjs')) {
      assert.deepEqual(
        proof.launches.map((p) => p.runner),
        ['node', 'fixture-broker']
      )
      assert.equal(result.broker.commands.length, 1)
      assert.equal(result.broker.commands[0].probe, 'record-sync')
      for (const change of [
        (broker) => broker.commands.pop(),
        (broker) => broker.commands.push(broker.commands[0]),
        (broker) => (broker.commands[0].status = 1)
      ]) {
        const forged = structuredClone(result)

        change(forged.broker)
        assert.throws(() => verifyNode(operation, forged, tool))
      }
    } else {
      assert.equal(proof.launches.length, 1)
    }

    done.push(id)
    cases += proof.cases.length
  }

  assert.deepEqual(done.sort(), names.sort())
  t.diagnostic(done.length + ' isolated tests and ' + cases + ' verified cases')
})
