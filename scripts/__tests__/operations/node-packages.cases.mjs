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

test('Node consumers require exact runtime exports and real upstream products without spawning commands', (t) => {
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
    'pointer',
    'projection',
    'rollback',
    'collaboration',
    'action',
    'retrieval'
  ].map(
    (scope) =>
      'test:apps/asyra-framework-site/__tests__/runtime-atlas-' +
      scope +
      '.test.mjs'
  )
  const owners = [
    'ai-agent-runtime',
    'collaboration',
    'factory',
    'feature-system',
    'system-context',
    'utils'
  ]
  const targets = owners.map((owner) => 'build:packages/' + owner)

  for (const id of names) {
    const op = graph.operation(id)

    assert.deepEqual(op.calls, [])
    assert.deepEqual(op.needs, targets)
    assert.ok(
      op.inputs.includes(
        'apps/asyra-framework-site/lib/runtime-atlas/runtime.mjs'
      )
    )
    assert.ok(!op.inputs.some((f) => f.includes('/src/')))
    assert.ok(!op.tools.includes('next'))
    assert.ok(!op.tools.includes('typescript'))
    assert.ok(op.tools.includes('rxjs'))
  }

  let count = 0
  const built = new Set()

  for (const id of graph.order(names)) {
    const operation = graph.operation(id)

    inventory.select(operation)
    const [{ material }] = registry.resources(operation)

    inventory.select(material)
    const tool = store.prepare(material)

    if (operation.runner === 'build') {
      assert.ok(!built.has(id))
      const item = { key: digest(operation), operation, tools: [tool.key] }

      compileTypes({ parent, source, tool, item, archive })
      built.add(id)
      continue
    }

    assert.throws(
      () => isolatedNode(operation, source, parent, tool, buildStore()),
      /Missing build/
    )
    const result = isolatedNode(operation, source, parent, tool, archive)
    const proof = verifyNode(operation, result, tool)

    assert.equal(proof.launches.length, 1)
    assert.equal(proof.cases.length, 1)
    for (const target of targets) {
      assert.ok(
        proof.reads.some((file) => file.startsWith(target.slice(6) + '/dist/')),
        target
      )
    }

    count += proof.cases.length
    const invalid = structuredClone(result)

    invalid.events.splice(1, 0, {
      type: 'access',
      kind: 'module',
      file: 'packages/unrelated/dist/index.js'
    })
    assert.throws(
      () => verifyNode(operation, invalid, tool),
      /Unexpected module/
    )
  }

  assert.equal(count, 6)
  t.diagnostic(
    built.size + ' unique runtime producers for ' + count + ' isolated cases'
  )
})
