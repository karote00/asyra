import test from 'node:test'
import path from 'node:path'
import assert from 'node:assert/strict'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { compileTypes } from '../../ci/execution/compiler.mjs'
import { buildStore } from '../../ci/execution/build-store.mjs'

test('all compiler projects that use only declaration producers compile in a sparse tree without developer installs', (t) => {
  const inventory = workingSource()
  const parent = testFolder(t)
  const graph = sourceOperations(inventory)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })
  const archive = buildStore()
  const completed = new Set()
  const products = new Set()
  const pending = []
  let roots = 0

  for (const id of graph.ids()) {
    const operation = graph.operation(id)

    if (operation.runner !== 'tsc' && operation.tool !== 'tsc') {
      continue
    }

    const other = graph.order([id]).filter((name) => {
      const entry = graph.operation(name)

      return entry.runner === 'build' && entry.tool !== 'tsc'
    })

    if (other.length) {
      pending.push([id, other])
      continue
    }

    for (const name of operation.needs) {
      assert.ok(products.has(name), name)
    }

    inventory.select(operation)
    const [{ material }] = registry.resources(operation)

    inventory.select(material)
    const tool = store.prepare(material)
    const item = { key: digest(operation), operation, tools: [tool.key] }
    const report = compileTypes({ parent, source, tool, item, archive })

    for (const file of report.observed.roots) {
      const name = (operation.project ?? id) + ' ' + file

      assert.ok(!completed.has(name), 'Repeated compiler input - ' + name)
      completed.add(name)
      roots++
    }

    if (operation.runner === 'build') {
      products.add(id)
    }

    t.diagnostic(id + ' - ' + report.observed.roots.length + ' roots')
  }

  assert.ok(
    products.has('build:packages/core') && products.has('build:sdk/simulation')
  )
  t.diagnostic(
    JSON.stringify({
      roots,
      producers: products.size,
      installations: store.effects.length,
      bundlerConsumers: pending.map((row) => row[0])
    })
  )
})
