import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { buildDeclarations } from '../../ci/operations/builds.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { compileTypes } from '../../ci/execution/compiler.mjs'
import { buildStore } from '../../ci/execution/build-store.mjs'
import { bundle, verifyBundle } from '../../ci/execution/bundler.mjs'

test('embedded styles scan only files compiled for the editor, including nested components', async () => {
  const { workspaceStyleSources } =
    await import('../../sdk-workspace-styles.mjs')
  const root = path.resolve('apps/asyra-design')
  const view = path.join(root, 'src/component.tsx')
  const helper = path.join(root, 'src/tree/action.ts')
  const css = path.join(root, 'src/index.css')
  const sources = workspaceStyleSources(root, [
    view,
    helper,
    view,
    path.join(root, 'src/types.d.ts'),
    path.resolve('node_modules/other.js')
  ])
  const value = sources.transform(
    "@import 'tailwindcss';\n@source inline('h-8');",
    css
  )

  assert.match(value, /source\(none\)/)
  assert.match(value, /@source inline\('h-8'\)/)
  assert.ok(value.includes('./tree/action.ts'))
  assert.equal(value.split('./component.tsx').length, 2)
  assert.doesNotMatch(value, /types\.d\.ts|node_modules/)
  assert.throws(() => workspaceStyleSources(root, []))
  assert.throws(() =>
    workspaceStyleSources(root, [
      path.join(root, 'src/__tests__/case.test.tsx')
    ])
  )
  assert.throws(() =>
    workspaceStyleSources(root, [path.join(root, 'src/*.ts')])
  )
  assert.equal(sources.transform('plain', css), null)
})

test('editor packages include the copied workspace host and require three distinct compiler phases before accepting public exports', (t) => {
  const inventory = workingSource()
  const graph = operationGraph({
    files: inventory.files,
    declarations: buildDeclarations(inventory)
  })
  const targets = ['build:sdk/whiteboard', 'build:sdk/design', 'build:sdk/bim']

  assert.deepEqual(
    graph.consumers('scripts/sdk-workspace-host.mjs'),
    [...targets].sort()
  )
  assert.ok(
    graph
      .operation('build:sdk/design')
      .inputs.includes('apps/asyra-design/tailwind.config.js')
  )
  const parent = testFolder(t)
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const archive = buildStore()
  const complete = new Set()

  for (const id of graph.order(targets)) {
    const operation = graph.operation(id)

    assert.ok(!complete.has(id))
    inventory.select(operation)
    const [{ material }] = registry.resources(operation)

    if (targets.includes(id)) {
      const needed = [
        '@types/react-dom',
        ...(id.endsWith('/design') ? ['@types/bezier-js', '@types/lodash'] : [])
      ]

      for (const name of needed) {
        assert.ok(material.project.dependencies[name], name)
      }
    }

    inventory.select(material)
    const tool = store.prepare(material)
    const item = { key: digest(operation), operation, tools: [tool.key] }
    const request = { item, source, tool, archive, parent }
    const report =
      operation.tool === 'tsc' ? compileTypes(request) : bundle(request)

    complete.add(id)
    if (!targets.includes(id)) {
      continue
    }

    assert.deepEqual(
      report.observed.compilers.map((row) => row.phase),
      ['workspace', 'declarations', 'package']
    )
    for (const file of [
      'index.d.ts',
      'index.js',
      'workspace-host.js',
      'workspace/workspace.js',
      'react.js'
    ]) {
      assert.ok(report.observed.writes.includes(file), file)
      const edited = structuredClone(report)

      edited.observed.writes = edited.observed.writes.filter((f) => f !== file)
      assert.throws(() => verifyBundle(item, edited))
    }

    for (const mutate of [
      (r) => r.compilers.pop(),
      (r) => {
        r.compilers[1] = r.compilers[0]
      },
      (r) => r.compilers[0].files.push('unrelated/sibling.ts'),
      (r) => r.addons.push('../unverified.node'),
      (r) => {
        r.copiedHost = '0'.repeat(64)
      }
    ]) {
      const edited = structuredClone(report)

      mutate(edited.observed)
      assert.throws(() => verifyBundle(item, edited))
    }

    t.diagnostic(id + ' - ' + report.observed.writes.length + ' verified files')
  }

  assert.ok(targets.every((id) => complete.has(id)))
})
