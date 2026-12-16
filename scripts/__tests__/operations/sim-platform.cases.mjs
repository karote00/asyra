import test from 'node:test'
import assert from 'node:assert/strict'
import { operationIndex } from '../../ci/operations/catalog.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'

test('portable simulation isolation checks require no child, sandbox executable or skipped case', (t) => {
  const snapshot = workingSource()
  const { tests, graph, forbidden } = operationIndex(snapshot)
  const entry = 'apps/asyra-sim/scripts/__tests__/consumer-isolation.test.mjs'
  const probe =
    'apps/asyra-sim/scripts/__tests__/consumer-sandbox.manual.test.mjs'
  const op = graph().operation('test:' + entry)

  assert.deepEqual(op.calls, [])
  assert.deepEqual(op.tools, [])
  assert.ok(op.inputs.includes('apps/asyra-sim/scripts/consumer-isolation.mjs'))
  assert.ok(!op.inputs.includes(probe))
  assert.deepEqual(tests.owners.get(probe)?.events, ['manual'])
  assert.equal(tests.owners.get(probe)?.reason, 'MACOS_CONSUMER_SANDBOX')
  assert.equal(forbidden(probe), true)
  const result = isolatedNode(op, snapshot.select(op), testFolder(t))

  assert.equal(result.code, 0, result.stderr)
  const report = verifyNode(op, result)

  assert.equal(report.launches.length, 1)
  assert.equal(report.cases.length, 2)
})
