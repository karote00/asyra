import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'

test('source-only drawing and submission checks do not load browser adapters, runtime or graphics tools', () => {
  const graph = sourceOperations(workingSource())

  for (const suffix of [
    'test-data/ai-drawing/__tests__/drawing-framing',
    '__tests__/test-entrypoints',
    '__tests__/conversation-contract-docs',
    '__tests__/taipei-101-live-contract'
  ]) {
    const op = graph.operation('test:apps/asyra-design/' + suffix + '.test.mjs')

    assert.deepEqual(op.tools, [], suffix)
    assert.ok(
      !op.inputs.some(
        (file) =>
          file.endsWith('runtime-access.ts') ||
          file.startsWith('packages/core/')
      ),
      suffix
    )
  }
})

test('tool-backed Node cases execute with the exact prepared resources and no implicit project install', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const rows = graph
    .ids()
    .map((id) => graph.operation(id))
    .filter(
      (o) =>
        o.runner === 'node' &&
        o.tools.length &&
        !o.calls.length &&
        !o.needs.length
    )
  const demanded = new Set()
  const source = inventory.select({ inputs: [], presence: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })
  let count = 0

  for (const op of rows) {
    const [{ material }] = registry.resources(op)

    assert.equal(material.kind, 'tools')
    inventory.select({ ...material, presence: [] })
    inventory.select(op)
    demanded.add(material.key)
    const ready = store.prepare(material)

    assert.throws(() => isolatedNode(op, source, parent), /tools/i)
    assert.throws(
      () => isolatedNode(op, source, parent, { ...ready }),
      /tools/i
    )
    const result = isolatedNode(op, source, parent, ready)
    const observed = verifyNode(op, result, ready)

    assert.equal(observed.launches.length, 1)
    assert.throws(() =>
      verifyNode(op, result, { ...ready, key: '0'.repeat(64) })
    )
    for (const type of ['addon', 'thread', 'compiler']) {
      const index = result.events.findIndex((event) => event.type === type)

      if (index < 0) {
        continue
      }

      const changed = structuredClone(result)
      const [removed] = changed.events.splice(index, 1)

      if (type !== 'addon' || !changed.events.some((e) => e.type === type)) {
        assert.throws(() => verifyNode(op, changed, ready))
      }

      changed.events.splice(index, 0, removed, removed)
      assert.throws(() => verifyNode(op, changed, ready))
      const forged = structuredClone(result)

      Object.assign(forged.events[index], {
        program: 'invalid',
        file: 'outside/injected.node',
        aliases: { missing: 'no' }
      })
      assert.throws(() => verifyNode(op, forged, ready))
    }

    count += observed.cases.length
  }

  assert.ok(rows.some((o) => o.id.endsWith('social-preview.test.mjs')))
  assert.equal(store.effects.length, demanded.size)
  t.diagnostic(
    rows.length +
      ' processes with ' +
      count +
      ' cases and ' +
      demanded.size +
      ' installations'
  )
})
