import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { buildDeclarations } from '../../ci/operations/builds.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { compileTypes, verifyCompiler } from '../../ci/execution/compiler.mjs'
import { buildStore } from '../../ci/execution/build-store.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { snapshotReader } from '../../ci/execution/materialize.mjs'

test('isolated compilation checks every planned root, emits only product bytes and rejects stale or incomplete build evidence', (t) => {
  const inventory = workingSource()
  const parent = testFolder(t)
  const graph = operationGraph({
    files: inventory.files,
    declarations: buildDeclarations(inventory)
  })
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const source = inventory.select({ inputs: [] })
  const store = toolStore({
    parent,
    source,
    cache: path.resolve('.yarn/cache')
  })
  const built = new Map()
  const archive = buildStore({
    save: (product) => built.set(product.id, product)
  })
  const ids = [
    'build:packages/utils',
    'typecheck:packages/utils/tsconfig.json',
    'build:packages/selection'
  ]

  for (const id of graph.order(ids)) {
    const operation = graph.operation(id)

    inventory.select(operation)
    const [{ material }] = registry.resources(operation)

    inventory.select(material)
    const tool = store.prepare(material)
    const item = { key: digest(operation), operation, tools: [tool.key] }
    const ctx = { parent, source, tool, item, archive }
    const report = compileTypes(ctx)

    verifyCompiler(item, report)
    assert.deepEqual(report.observed.roots, operation.members.slice().sort())
    for (const mutate of [
      (v) => v.roots.pop(),
      (v) => v.roots.push(v.roots[0]),
      (v) => v.errors++,
      (v) => v.files.push('outside.ts'),
      (v) => (v.tools = []),
      (v) => v.programs++
    ]) {
      const copy = structuredClone(report)

      mutate(copy.observed)
      assert.throws(() => verifyCompiler(item, copy))
    }

    if (operation.runner === 'build') {
      const product = built.get(id)

      assert.equal(report.observed.output.digest, product.digest)
      assert.ok(fs.existsSync(path.join(product.path, 'index.d.ts')))
      assert.ok(fs.existsSync(path.join(product.path, 'index.js')))
      assert.ok(!fs.existsSync(path.join(product.path, '__tests__')))
      const corrupted = structuredClone(report)

      corrupted.observed.output.members = 0
      assert.throws(() => verifyCompiler(item, corrupted))

      const duplicate = () => compileTypes(ctx)

      assert.throws(duplicate, /Duplicate/)
    } else {
      assert.equal(report.observed.output, null)
      const file = operation.members[0]
      const data = Buffer.from(
        inventory.read(file) + '\nconst invalidType: number = "bad"\n'
      )
      const altered = snapshotReader(
        {
          ...source.entries,
          [file]: { mode: '100644', oid: blobId(data), size: data.length }
        },
        (f) => (f === file ? data : source.bytes(f))
      )

      assert.throws(() => compileTypes({ ...ctx, source: altered }), /TS2322/)
    }
  }

  const original = built.get('build:packages/utils')
  const warm = buildStore({
    restore: () => original,

    authenticate: () => true
  })
  const record = {
    key: original.key,
    digest: original.digest,
    kind: 'build',
    proof: digest('proof')
  }

  assert.equal(warm.restore(original.id, record).digest, original.digest)
  const changed = { ...record, digest: digest('other') }

  assert.throws(() =>
    buildStore({
      restore: () => original,

      authenticate: () => true
    }).restore(original.id, changed)
  )
  const file = path.join(original.path, 'index.js')

  fs.chmodSync(file, 0o644)
  fs.appendFileSync(file, '// stale')
  assert.throws(() =>
    buildStore({
      restore: () => original,

      authenticate: () => true
    }).restore(original.id, record)
  )
})
