import assert from 'node:assert/strict'
import fs from 'node:fs'
import { sealExternals } from '../../ci/execution/site.mjs'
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

const owner = 'apps/asyra-framework-site'
const id = 'build:' + owner
const inventory = workingSource()
const graph = operationGraph({
  files: inventory.files,
  declarations: buildDeclarations(inventory)
})

test('the site owns its worker, plugins, pages and compiler roots exactly once', () => {
  const build = graph.operation(id)
  const check = graph.operation('typecheck:' + owner + '/tsconfig.json')

  for (const file of [
    'workers/runtime-atlas.worker.ts',
    'app/page.tsx',
    'components/runtime-atlas.tsx'
  ]) {
    assert.ok(build.inputs.includes(owner + '/' + file), file)
    assert.ok(build.site.roots.includes(owner + '/' + file))
  }

  assert.ok(build.tools.includes('typescript'))
  assert.ok(build.tools.includes('@tailwindcss/postcss'))
  assert.deepEqual(
    check.members.filter((f) => build.site.roots.includes(f)),
    []
  )
  assert.ok(
    !build.inputs.some(
      (f) => f.includes('/__tests__/') || f.startsWith(owner + '/assets/')
    )
  )
  assert.ok(build.site.routes.includes('/docs/start/custom-composition'))
})

test('external links can only resolve to the declared package inside the verified installation', (t) => {
  const parent = testFolder(t)
  const dist = path.join(parent, 'dist')
  const modules = path.join(parent, 'node_modules')
  const linked = path.join(dist, 'node_modules/shiki-aabbccddeeff0011')
  const expected = path.join(modules, 'shiki')
  const wrong = path.join(modules, 'other')

  fs.mkdirSync(path.dirname(linked), { recursive: true })
  fs.mkdirSync(expected, { recursive: true })
  fs.mkdirSync(wrong)
  fs.symlinkSync(wrong, linked)
  assert.throws(() => sealExternals(dist, modules, ['shiki']))
  fs.unlinkSync(linked)
  fs.symlinkSync(expected, linked)
  assert.throws(() => sealExternals(dist, modules, []))
  fs.writeFileSync(path.join(expected, 'index.js'), 'export default 1')
  sealExternals(dist, modules, ['shiki'])
  assert.ok(fs.lstatSync(linked).isDirectory())
  assert.equal(
    fs.readFileSync(path.join(linked, 'index.js'), 'utf8'),
    'export default 1'
  )
})

test('a sparse Next build verifies compiler execution, worker registrations and prerendered content', (t) => {
  const parent = testFolder(t)
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const archive = buildStore()

  for (const name of graph.order([id])) {
    const operation = graph.operation(name)

    inventory.select(operation)
    const [{ material }] = registry.resources(operation)

    inventory.select(material)
    const tool = store.prepare(material)
    const item = { key: digest(operation), operation, tools: [tool.key] }
    const request = { item, source, tool, archive, parent }

    if (name !== id) {
      compileTypes(request)
      continue
    }

    const report = bundle(request)

    for (const mutate of [
      (r) => r.roots.pop(),
      (r) => r.routes.pop(),
      (r) => r.processes.pop(),
      (r) => r.processes.push(r.processes[0]),
      (r) => r.writes.splice(r.writes.indexOf('BUILD_ID'), 1)
    ]) {
      const bad = structuredClone(report)

      mutate(bad.observed)
      assert.throws(() => verifyBundle(item, bad))
    }

    const { routes, roots, processes } = report.observed

    t.diagnostic(
      JSON.stringify({
        routes: routes.length,
        roots: roots.length,
        processes: processes.length
      })
    )
  }
})
