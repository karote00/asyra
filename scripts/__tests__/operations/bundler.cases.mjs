import { launchChild } from '../../ci/execution/vitest-process.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { buildDeclarations } from '../../ci/operations/builds.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { compileTypes } from '../../ci/execution/compiler.mjs'
import { buildStore } from '../../ci/execution/build-store.mjs'
import { bundle, verifyBundle } from '../../ci/execution/bundler.mjs'

test('the library builds in isolation, verifies every declaration and rejects a caught extra launch', async (t) => {
  const inventory = workingSource()
  const graph = operationGraph({
    files: inventory.files,
    declarations: buildDeclarations(inventory)
  })
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const parent = testFolder(t)
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })
  const products = new Map()
  const archive = buildStore({ save: (row) => products.set(row.id, row) })
  const id = 'build:packages/design-system'

  function prepare(name) {
    const operation = graph.operation(name)

    inventory.select(operation)
    const [{ material }] = registry.resources(operation)

    inventory.select(material)
    const tool = store.prepare(material)

    return {
      parent,
      source,
      tool,
      archive,
      item: { key: digest(operation), operation, tools: [tool.key] }
    }
  }

  for (const name of graph.order([id])) {
    if (name !== id) {
      compileTypes(prepare(name))
    }
  }

  const request = prepare(id)
  const { item } = request
  const config = item.operation.owner + '/vite.config.ts'
  const marker = path.join(parent, 'forbidden')
  const injected = Buffer.from(
    "import child from 'node:child_process'\ntry { child.spawnSync(process.execPath, ['-e', " +
      JSON.stringify(
        'require("node:fs").writeFileSync(' + JSON.stringify(marker) + ',"")'
      ) +
      ']) } catch {}\n' +
      source.bytes(config)
  )

  assert.throws(
    () =>
      bundle({
        ...request,
        source: {
          ...source,

          bytes: (f) => (f === config ? injected : source.bytes(f))
        }
      }),
    /Unexpected tool launch/
  )
  assert.ok(!products.has(id) && !fs.existsSync(marker))
  const report = bundle(request)

  const second = testFolder(t)
  const isolated = toolStore({
    parent: second,
    source,
    cache: path.resolve('.yarn/cache')
  })
  const fresh = buildStore()

  for (const name of graph.order([id])) {
    const operation = graph.operation(name)
    const [{ material }] = registry.resources(operation)
    const tool = isolated.prepare(material)
    const run = name === id ? bundle : compileTypes
    const result = await run({
      parent: second,
      source,
      tool,
      archive: fresh,
      launch: launchChild,
      item: { key: digest(operation), operation, tools: [tool.key] }
    })
    const { digest: hash, bytes, members } = products.get(name)

    assert.deepEqual(result.observed.output, { digest: hash, bytes, members })
  }

  assert.deepEqual([...products.keys()], ['build:packages/utils', id])
  for (const file of [
    'index.es.js',
    'index.umd.js',
    'design-system.css',
    ...item.operation.declarations
  ]) {
    assert.ok(
      fs.statSync(path.join(products.get(id).path, file)).size > 0,
      file
    )
  }

  assert.ok(
    report.observed.addons.some((name) => name.startsWith('@rolldown/binding-'))
  )
  for (const edit of [
    (r) => r.addons.push('../unverified.node'),
    (r) => {
      r.configName = 'vite.build.config.ts'
    },
    (r) => {
      r.addons = []
    },
    (r) => {
      r.tools = []
    },
    (r) => {
      r.writes = r.writes.filter((file) => file !== 'index.d.ts')
    },
    (r) => {
      r.writes.push('unplanned.js')
    },
    (r) => {
      r.modules = []
    },
    (r) => {
      r.modules.push('other/src/main.ts')
    },
    (r) => {
      r.output.digest = ''
    }
  ]) {
    const copy = structuredClone(report)

    edit(copy.observed)
    assert.throws(() => verifyBundle(item, copy))
  }

  assert.throws(() => bundle(request), /Duplicate build/)
})
