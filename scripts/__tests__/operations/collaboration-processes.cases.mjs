import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { collaborationFixture } from '../../ci/execution/collaboration-fixture.mjs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { compileTypes } from '../../ci/execution/compiler.mjs'
import { bundle } from '../../ci/execution/bundler.mjs'
import { buildStore } from '../../ci/execution/build-store.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'

test('collaboration uses a single scoped server bundle, an independent type check and only the observed loopback processes', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const owner = 'apps/asyra-design'
  const testId = 'test:' + owner + '/__tests__/collaboration-server.test.mjs'
  const build = 'build:' + owner + '/dist/collaboration-server'
  const check = 'typecheck:' + owner + '/tsconfig.collaboration-server.json'
  const op = graph.operation(testId)

  assert.ok(op.needs.includes(build))
  assert.ok(!op.tools.includes('vite'))
  assert.ok(graph.consumers(owner + '/collaboration-server.ts').includes(build))
  assert.ok(
    !graph
      .inputs(build)
      .some(
        (f) =>
          f.includes('/public/') ||
          f.includes('/__tests__/') ||
          f.endsWith('.tsx')
      )
  )
  const parent = testFolder(t)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })
  const archive = buildStore()
  const ordered = graph.order([check, testId])

  assert.equal(ordered.filter((id) => id === build).length, 1)
  assert.ok(!ordered.includes('build:' + owner))
  for (const id of ordered) {
    const operation = graph.operation(id)

    inventory.select(operation)
    const [{ material }] = registry.resources(operation)

    inventory.select(material)
    const tool = store.prepare(material)
    const request = {
      source,
      parent,
      tool,
      archive,
      item: { operation, tools: [tool.key], key: digest(operation) }
    }

    t.diagnostic(id)
    if (id === testId) {
      const result = isolatedNode(operation, source, parent, tool, archive)

      assert.ok(
        result.events.find((e) => e.type === 'summary')?.success,
        JSON.stringify(result.broker?.denied.slice(0, 2)) +
          ' ' +
          result.stderr.slice(0, 1200)
      )
      const report = verifyNode(operation, result, tool)

      // The compiled protocol boundary check reads modules without starting a server.
      assert.equal(report.cases.length, 32)
      assert.equal(report.launches.filter((r) => r.probe).length, 31)
      const tamper = structuredClone(result)

      tamper.broker.finished[0].code = 1
      assert.throws(() => verifyNode(operation, tamper, tool))
    } else if (operation.tool === 'tsc') {
      compileTypes(request)
    } else {
      assert.equal(id, build)
      const { observed } = bundle(request)

      assert.deepEqual(observed.writes, [
        'collaboration-server/collaboration-server.js'
      ])
    }
  }
})

test('collaboration rejects extra process options, inherited environment and alternate entry points before launch', () => {
  const cwd = path.resolve('apps/asyra-design')
  const args = ['dist/collaboration-server/collaboration-server.js']
  const options = { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: {} }

  const probe = (override) =>
    collaborationFixture('collaboration-ordinary', {
      method: 'spawn',
      file: process.execPath,
      args,
      options,
      ...override
    })

  assert.throws(() => probe({ options: { ...options, shell: true } }), /shell/)
  assert.throws(
    () =>
      probe({
        options: { ...options, env: { NODE_OPTIONS: '--trace-warnings' } }
      }),
    /NODE_OPTIONS/
  )
  assert.throws(
    () => probe({ args: ['--import', 'unplanned', ...args] }),
    /unplanned/
  )
})

test('the document allowlist runs cold without granting the server fixture or its builds', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const prefix = 'apps/asyra-design/'

  const testId = (name) => 'test:' + prefix + '__tests__/' + name + '.test.mjs'

  const passive = graph.operation(testId('framework-runtime-boundary'))
  const server = graph.operation(testId('collaboration-server'))
  const loader = prefix + '__tests__/collaboration-modules.mjs'

  assert.deepEqual(passive.needs, [])
  assert.deepEqual(passive.tools, [])
  assert.deepEqual(graph.order([passive.id]), [passive.id])
  assert.ok(!graph.consumers(loader).includes(passive.id))
  assert.ok(server.inputs.includes(loader))
  assert.ok(server.inputs.includes(prefix + 'server/document-backend.ts'))
  for (const name of ['collaboration', 'ai-agent-runtime']) {
    assert.ok(server.needs.includes('build:packages/' + name))
  }

  const result = isolatedNode(passive, inventory.select(passive), testFolder(t))
  const { reads } = verifyNode(passive, result)

  assert.ok(reads.includes(prefix + 'server/document-backend.ts'))
  assert.ok(!reads.includes(loader))
})
