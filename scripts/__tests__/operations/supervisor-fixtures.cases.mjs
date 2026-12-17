import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { testFolder, workingSource } from './worker-fixture.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'

test('supervisors run only their synthetic child protocols, reject unexpected launches and need no installation', (t) => {
  const source = workingSource()
  const graph = sourceOperations(source)
  const parent = testFolder(t)
  const entries = [
    ['apps/asyra-sim', 'supervise-tests', 19],
    ['apps/asyra-fieldscope', 'supervise-tests', 16],
    ['apps/asyra-fieldscope', 'run-profile-groups', 27]
  ]

  for (const [owner, script, expected] of entries) {
    const file = owner + '/scripts/__tests__/' + script + '.test.mjs'
    const op = graph.operation('test:' + file)

    assert.ok(op.inputs.includes(owner + '/scripts/' + script + '.py'))
    assert.deepEqual(op.tools, [])
    assert.deepEqual(op.needs, [])
    assert.ok(!op.inputs.some((f) => f.endsWith('.profile.test.ts')))
    const input = source.select(op)
    const result = isolatedNode(op, input, parent)

    assert.ok(
      result.events.find((e) => e.type === 'summary')?.success,
      file +
        ' ' +
        JSON.stringify(result.broker?.denied.slice(0, 2)) +
        ' ' +
        result.stderr.slice(0, 800)
    )
    for (const command of result.broker.commands) {
      assert.equal(command.executable, '/usr/bin/python3', command.probe)
    }

    const report = verifyNode(op, result)
    const lookup = structuredClone(result)

    lookup.broker.commands[0].executable = 'python3'
    lookup.events.find((event) => event.type === 'probe').executable = 'python3'
    assert.throws(() => verifyNode(op, lookup))

    assert.equal(report.launches.filter((e) => e.probe).length, expected)
    t.diagnostic([file, expected, report.cases.length].join(' '))
    const tamper = structuredClone(result)

    tamper.broker.commands.pop()
    assert.throws(() => verifyNode(op, tamper))
    const bad = isolatedNode(
      op,
      {
        entries: input.entries,

        bytes: (f) =>
          f !== file
            ? input.bytes(f)
            : Buffer.from(
                input.bytes(f).toString().replaceAll("'python3'", "'other'")
              )
      },
      parent
    )

    assert.ok(bad.broker.denied.length)
    assert.throws(
      () => verifyNode(op, bad),
      (error) => {
        assert.ok(error.message.includes(bad.broker.denied[0]))

        return true
      }
    )
  }
})

test('the process-state reader accepts only the just-observed descendant and preserves a reaped process', (t) => {
  const sample = {
    probe: 'supervisor:sim:descendant:1:1',
    children: [5],
    descendant: 7
  }
  const request = { method: 'process-state', file: '/proc/7/stat' }

  const read = (name) => {
    assert.equal(name, request.file)

    return '7 (fixture) Z'
  }

  return import('../../ci/execution/supervisor-fixture.mjs').then(
    ({ processState }) => {
      assert.deepEqual(processState(request, sample, read), {
        state: '7 (fixture) Z'
      })
      assert.deepEqual(
        processState(request, sample, () => {
          throw Object.assign(Error(), { code: 'ENOENT' })
        }),
        { missing: true }
      )
      assert.throws(() => processState(request, null, read))
      for (const file of [
        '/proc/5/stat',
        '/proc/7/status',
        '/proc/7/../8/stat',
        '/proc/7/stat/'
      ]) {
        assert.throws(() =>
          processState({ ...request, file }, sample, () => assert.fail('read'))
        )
      }

      t.diagnostic('Only the recorded PID can be inspected')
    }
  )
})
