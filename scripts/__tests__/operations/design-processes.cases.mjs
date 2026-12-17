import {
  producerFixture,
  inspectProducer
} from '../../ci/execution/deadline-fixture.mjs'
import { nativeFixture } from '../../ci/execution/native-fixture.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { testFolder, workingSource } from './worker-fixture.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'

const root = 'apps/asyra-design/test-data/'

function exercise(t, dir, name, cases, count, children) {
  const inventory = workingSource()
  const file = root + dir + '/__tests__/' + name + '.test.mjs'
  const op = sourceOperations(inventory).operation('test:' + file)
  const program = root + dir + '/' + name + '.mjs'

  assert.ok(op.inputs.includes(program), program)
  assert.deepEqual(op.tools, [])
  assert.deepEqual(op.needs, [])
  const area = testFolder(t)
  const snapshot = inventory.select(op)
  const result = isolatedNode(op, snapshot, area)

  assert.ok(
    result.events.find((e) => e.type === 'summary')?.success,
    JSON.stringify(result.broker?.denied) + ' ' + result.stderr.slice(0, 900)
  )
  const report = verifyNode(op, result)

  assert.equal(report.cases.length, cases)
  assert.equal(report.launches.filter((e) => e.probe).length, count)
  assert.equal(
    report.launches.filter((e) => e.runner === 'fixture-child').length,
    children
  )
  const tamper = structuredClone(result)

  tamper.broker.finished.pop()
  assert.throws(() => verifyNode(op, tamper))

  return { result, op }
}

test('offline native proxy includes its real source and proves both generations of launches', (t) => {
  const { result, op } = exercise(
    t,
    'knowledge-evaluation',
    'native-provider-proxy',
    3,
    6,
    6
  )
  const bad = structuredClone(result)

  bad.broker.finished[0].child.code = 0
  assert.throws(() => verifyNode(op, bad))
})
test('deadline workers observe and stop only the private producers including leaderless groups', (t) => {
  const { result, op } = exercise(
    t,
    'ai-drawing',
    'live-test-deadline',
    7,
    10,
    2
  )

  assert.equal(
    result.broker.inspections.filter((v) => v.action === 'list').length,
    5
  )
  const bad = structuredClone(result)

  bad.broker.inspections[0].pid = 1
  assert.throws(() => verifyNode(op, bad))
})

test('rejects unowned process inspection, command changes and unexpected proxy programs before launch', () => {
  const other = { method: 'kill', pid: -1, signal: 'SIGKILL' }

  assert.throws(() => inspectProducer(other, new Set(), []))
  assert.throws(() =>
    inspectProducer(
      { method: 'inspect', file: 'ps', args: ['-axo', 'command='] },
      new Set(),
      []
    )
  )
  assert.throws(() =>
    producerFixture('deadline-idle', {
      method: 'spawn',
      file: process.execPath,
      args: ['-e', ''],
      options: { stdio: 'ignore', detached: true }
    })
  )
  assert.throws(() =>
    nativeFixture('native-state', {
      file: process.execPath,
      args: ['program', 'elsewhere'],
      options: {}
    })
  )
})
