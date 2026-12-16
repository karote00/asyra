import { runOwnedBuildCommand } from '../workspace-build-validation-helpers.mjs'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'

const entry = 'apps/asyra-sim/scripts/__tests__/local-server.test.mjs'

test('the simulation server runs only its own CLI and releases the port after a real interrupt', (t) => {
  const snapshot = workingSource()
  const op = sourceOperations(snapshot).operation('test:' + entry)

  assert.ok(op.inputs.includes('apps/asyra-sim/scripts/local-server.mjs'))
  assert.deepEqual(op.tools, [])
  const parent = testFolder(t)
  const source = snapshot.select(op)
  const result = isolatedNode(op, source, parent)

  assert.equal(
    result.code,
    0,
    JSON.stringify(result.broker?.denied) + ' ' + result.stderr.slice(0, 680)
  )
  const report = verifyNode(op, result)

  assert.equal(report.cases.length, 6)
  assert.equal(report.launches.length, 3)
  assert.equal(report.launches[2].probe, 'loopback-server')
  const copy = structuredClone(result)

  copy.broker.commands[0].status = 1
  assert.throws(() => verifyNode(op, copy))
  for (const [needle, change] of [
    ['cwd: root,', 'cwd: root, shell: true,'],
    ['cwd: root,', "cwd: root, env: {NODE_OPTIONS:'--test'},"],
    [
      "await readFile(new URL('../local-server.mjs', import.meta.url))",
      '\'process.stdout.write("unplanned")\''
    ]
  ]) {
    const before = source.bytes(entry).toString()
    const after = before.replace(needle, change)

    assert.notEqual(after, before)
    const denied = isolatedNode(
      op,
      {
        entries: source.entries,

        bytes: (file) =>
          file === entry ? Buffer.from(after) : source.bytes(file)
      },
      parent
    )

    assert.deepEqual(denied.broker.commands, [])
    assert.ok(denied.broker.denied.length > 0)
    assert.throws(() => verifyNode(op, denied))
  }
})

test('invalid bundle arguments stop before any output is written', () => {
  const result = spawnSync(
    process.execPath,
    ['scripts/developer-agent-bundle.mjs', '--write', '--unknown'],
    { encoding: 'utf8' }
  )

  assert.equal(result.status, 1)
  assert.match(result.stderr, /Usage:/)
  assert.equal(result.stdout, '')
})

test('a timed-out build command terminates its descendant process', async () => {
  let failure

  try {
    await runOwnedBuildCommand(
      'sh',
      ['-c', 'sleep 30 & echo "descendant=$!"; wait'],
      { githubActions: false, timeoutMs: 100 }
    )
  } catch (error) {
    failure = error
  }

  assert.match(failure?.message ?? '', /timed out/u)
  const descendantPid = Number(failure.output.match(/descendant=(\d+)/u)?.[1])

  assert.ok(Number.isInteger(descendantPid) && descendantPid > 0)
  let status = ''

  for (let attempt = 0; attempt < 20; attempt += 1) {
    status = spawnSync('ps', ['-o', 'stat=', '-p', String(descendantPid)], {
      encoding: 'utf8'
    }).stdout.trim()
    if (status === '' || status.startsWith('Z')) {
      break
    }

    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  assert.ok(status === '' || status.startsWith('Z'), status)
})
