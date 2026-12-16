import test from 'node:test'
import assert from 'node:assert/strict'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { testFolder, workingSource } from './worker-fixture.mjs'

const commands = new Map([
  ['scripts/__tests__/wait-for-http.test.mjs', []],
  [
    'apps/asyra-design/__tests__/app-environment.test.mjs',
    ['backend-environment']
  ],
  [
    'apps/asyra-design/scripts/__tests__/native-client-admission.test.mjs',
    ['node-version']
  ],
  ['scripts/__tests__/node-runtime-contract.test.mjs', ['yarn-version']]
])

test('readiness and runtime contracts execute only the exact probes they own', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const parent = testFolder(t)

  for (const [file, probes] of commands) {
    const op = graph.operation('test:' + file)

    assert.deepEqual(op.tools, [])
    if (!probes.length) {
      assert.deepEqual(op.calls, [])
    }

    const result = isolatedNode(op, inventory.select(op), parent)

    assert.equal(
      result.events.find((e) => e.type === 'summary')?.success,
      true,
      result.stderr
    )
    const report = verifyNode(op, result)

    assert.deepEqual(
      report.launches.slice(1).map((e) => e.probe),
      probes
    )
    if (!probes.length) {
      continue
    }

    if (probes[0] === 'node-version') {
      const source = inventory.select(op)
      const fixture = {
        bytes: (name) =>
          name === file
            ? Buffer.from(
                source.bytes(name).toString() +
                  `
          import { execFileSync } from 'node:child_process'
          try {
            execFileSync(process.execPath,['-e','process.stdout.write("unexpected child")'],{stdio:'inherit'})
          } catch {}
        `
              )
            : source.bytes(name),

        entries: source.entries
      }
      const denied = isolatedNode(op, fixture, parent)

      assert.ok(
        denied.events.some(
          (e) => e.type === 'launch' && e.method === 'unplanned probe'
        )
      )
      assert.equal(denied.stdout, '')
      assert.throws(() => verifyNode(op, denied))
    }

    for (const mode of ['missing', 'duplicate', 'wrong', 'failed']) {
      const changed = structuredClone(result)
      const events = changed.events
      const index = events.findIndex((e) => e.type === 'probe')

      assert.ok(index > 0)
      if (mode === 'missing') {
        events.splice(index, 1)
      }

      if (mode === 'duplicate') {
        events.splice(index, 0, events[index])
      }

      if (mode === 'wrong') {
        events[index].probe = 'other'
      }

      if (mode === 'failed') {
        events[index].status = 1
      }

      assert.throws(() => verifyNode(op, changed))
    }
  }
})
