import { releaseFixture } from '../../ci/execution/release-fixture.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'

function prepare(parent, inventory, op) {
  const source = inventory.select(op)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  let tool

  if (op.tools.length) {
    const [{ material }] = registry.resources(op)

    inventory.select(material)
    tool = toolStore({
      parent,
      source,
      cache: path.resolve('.yarn/cache')
    }).prepare(material)
  }

  const result = isolatedNode(op, source, parent, tool)

  assert.ok(
    result.events.find((e) => e.type === 'summary')?.success,
    JSON.stringify(result.broker?.denied.slice(0, 2)) +
      ' ' +
      result.stderr.slice(0, 960)
  )
  const report = verifyNode(op, result, tool)

  return { op, source, tool, result, report, parent }
}

test('release contract, metadata, generator, CLI and workspace tests use separate inputs and cannot launch a product gate', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)
  let cases = 0

  for (const [name, count, launches] of [
    ['automation', 7, 6],
    ['template-policy', 9, 0],
    ['package-metadata', 6, 0],
    ['generator', 1, 5],
    ['editor-managers', 3, 5],
    ['validation-workspace', 2, 6]
  ]) {
    const file = 'scripts/__tests__/release-' + name + '.test.mjs'
    const op = graph.operation('test:' + file)

    assert.deepEqual(op.needs, [])
    if (name === 'generator') {
      assert.deepEqual(op.tools, ['glob'])
    }

    assert.ok(
      !op.inputs.some(
        (f) => f.includes('/e2e/') || f.endsWith('release-validation-run.js')
      )
    )
    if (name !== 'package-metadata' && name !== 'automation') {
      assert.ok(!op.inputs.includes('packages/utils/package.json'), name)
    }

    const { report } = prepare(parent, inventory, op)

    t.diagnostic([name, report.cases.length, report.launches.length].join(' '))
    assert.equal(report.cases.length, count)
    assert.equal(report.launches.filter((e) => e.probe).length, launches)
    cases += report.cases.length
  }

  assert.equal(cases, 28)
})
test('tracked environment secrets fail before materialization without reading a value', () => {
  const source = workingSource()
  const secret = 'apps/asyra-design/.env'

  assert.throws(
    () =>
      sourceOperations({
        ...source,
        files: source.files.concat(secret),

        read(file) {
          assert.notEqual(file, secret)

          return source.read(file)
        }
      }),
    /Tracked local environment/
  )
})

test('release probes reject a missing plan flag or an unrelated CLI before starting a command', async () => {
  for (const args of [
    ['scripts/release-validate.js', '--prod=asyra-design'],
    ['scripts/release-framework.js', '--plan'],
    ['--test']
  ]) {
    await assert.rejects(
      releaseFixture('release:plan:0:0', {
        file: process.execPath,
        method: 'spawnSync',
        args,
        options: { cwd: process.cwd(), encoding: 'utf8' }
      })
    )
  }
})
