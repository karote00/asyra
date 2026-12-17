import { bundle } from '../../ci/execution/bundler.mjs'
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

test('every compiler project and Vite producer runs in a sparse tree without developer installs', (t) => {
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
  const bundles = new Set()
  let roots = 0

  for (const id of graph.ids()) {
    const operation = graph.operation(id)

    const vite = operation.tool === 'vite'

    if (!vite && operation.runner !== 'tsc' && operation.tool !== 'tsc') {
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
    const request = { parent, source, tool, item, archive }

    if (vite) {
      const report = bundle(request)

      products.add(id)
      bundles.add(id)
      t.diagnostic(id + ' - ' + report.observed.modules.length + ' modules')
      continue
    }

    const report = compileTypes(request)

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
  for (const file of [
    'apps/asyra-bim/tsconfig.json',
    'apps/asyra-design/tsconfig.typecheck.json'
  ]) {
    assert.ok(
      [...completed].some((check) => check.startsWith(file + ' ')),
      file
    )
  }

  assert.ok(bundles.has('build:packages/design-system'))
  assert.equal(
    bundles.size,
    graph.ids().filter((id) => graph.operation(id).tool === 'vite').length
  )
  t.diagnostic(
    JSON.stringify({
      roots,
      producers: products.size,
      installations: store.effects.length,
      bundles: [...bundles]
    })
  )
})
