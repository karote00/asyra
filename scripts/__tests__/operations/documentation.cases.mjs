import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { accessContracts } from '../../ci/operations/access.mjs'
import { inputGraph } from '../../ci/operations/inputs.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { snapshotReader } from '../../ci/execution/materialize.mjs'
import * as trees from '../../ci/planning/trees.mjs'
import path from 'node:path'

const owner = 'scripts/docs/__tests__/'

const id = (name) => 'test:' + owner + 'public-' + name + '.test.mjs'

const index = 'docs/public/generated/api-index.json'
const validations = [
  'documentation-validation',
  'readme-validation',
  'documentation'
].map(id)
const producer = id('api-sources')

test('guidance tracks present and missing directory links in the selected source', () => {
  const root = 'scripts/__tests__/agent-guidance.test.mjs'
  const inventory = workingSource()
  const { files } = inventory

  function read(file) {
    if (file === 'docs/ai/framework/GETTING_STARTED.md') {
      return '[Rules](rules/) [Missing](missing-guide/)'
    }

    return inventory.read(file)
  }

  const graph = inputGraph({
    files,
    roots: [root],
    read,
    declarations: accessContracts(files, read)
  })

  graph.requireResolved(root)
  assert.ok(graph.presence(root).includes('docs/ai/framework/rules'))
  assert.ok(graph.absent(root).includes('docs/ai/framework/missing-guide'))
  assert.deepEqual(graph.consumers('docs/ai/framework/rules'), [root])
  assert.deepEqual(graph.consumers('docs/ai/framework/missing-guide'), [root])
})

test('only the generation owner can traverse the compiler API graph and a stale checked index fails', (t) => {
  const inventory = workingSource()
  const batches = []
  const reads = new Set()
  const graph = sourceOperations({
    files: inventory.files,

    prefetch(paths) {
      assert.ok(paths.every((file) => !reads.has(file)))
      batches.push(paths)
    },

    read(file) {
      reads.add(file)

      return inventory.read(file)
    }
  })

  for (const paths of [
    ['apps/asyra-sim/README.md', 'docs/ai/apps/asyra-sim/README.md'],
    ['packages/core/README.md', 'README.md'],
    [
      'apps/asyra-framework-site/app/globals.css',
      'apps/asyra-framework-site/app/styles/tokens.css'
    ]
  ]) {
    assert.equal(
      batches.filter((batch) => paths.every((f) => batch.includes(f))).length,
      1,
      paths.join(', ')
    )
  }

  const requested = batches.flat()

  assert.equal(new Set(requested).size, requested.length)
  assert.ok(requested.every((f) => reads.has(f)))

  const source = 'scripts/docs/public-api-sources.mjs'

  assert.ok(graph.operation(producer).inputs.includes(source))
  assert.ok(graph.operation(producer).inputs.includes(index))
  assert.deepEqual(graph.operation(producer).calls, [])
  assert.ok(
    !graph.operation(producer).inputs.some((file) => file.endsWith('.md'))
  )
  assert.ok(
    !graph
      .operation(producer)
      .inputs.includes('docs/public/content-manifest.json')
  )
  assert.ok(
    graph.operation(producer).typeSources.includes('packages/core/src/index.ts')
  )
  for (const consumer of validations) {
    const op = graph.operation(consumer)

    assert.ok(
      !op.inputs.includes(source),
      consumer + ' recursively generates the API index'
    )
    assert.ok(op.inputs.includes(index), consumer + ' missed the checked index')
    assert.deepEqual(op.calls, [])
    // Some update guides cite a package entry as a canonical text source.
    // Only those declared files may be opened, never the full import graph.
    const cited = new Set(
      JSON.parse(
        inventory.read('docs/public/content-manifest.json')
      ).pages.flatMap((p) => p.sources)
    )
    const packages = op.inputs.filter(
      (file) => file.startsWith('packages/') && file.includes('/src/')
    )

    assert.deepEqual(
      packages.filter((file) => !cited.has(file)),
      []
    )
    if (consumer === id('readme-validation')) {
      assert.deepEqual(packages, [])
    }
  }

  const parent = testFolder(t)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const snapshot = inventory.select({ inputs: [] })
  const store = toolStore({
    source: snapshot,
    parent,
    cache: path.resolve('.yarn/cache')
  })

  for (const operation of [...validations, producer]) {
    const op = graph.operation(operation)
    const [profile] = registry.resources(op)

    if (operation === producer) {
      const deps = profile.material.project.dependencies

      for (const name of ['lodash', 'react', 'react-dom', 'three']) {
        assert.ok(
          deps[name] && deps['@types/' + name],
          name + ' API declarations'
        )
      }
    }

    if (profile) {
      inventory.select(profile.material)
    }

    const resource = profile && store.prepare(profile.material)

    inventory.select(op)
    const result = isolatedNode(op, snapshot, parent, resource)
    const report = verifyNode(op, result, resource)

    t.diagnostic(operation + ' verified ' + report.cases.length + ' cases')
    assert.ok(report.reads.includes(index))
    if (operation === producer) {
      const stale = workingSource()
      const bad = stale.select(op)
      const data = Buffer.from('{}')
      const { blobId } = trees

      bad.entries[index] = {
        mode: '100644',
        size: data.length,
        oid: blobId(data)
      }
      const altered = snapshotReader(bad.entries, (file) =>
        file === index ? data : bad.bytes(file)
      )
      const rejected = isolatedNode(op, altered, parent, resource)

      assert.match(rejected.stderr, /api-index\.json is stale/)
      assert.throws(() => verifyNode(op, rejected, resource))
    }
  }
})
