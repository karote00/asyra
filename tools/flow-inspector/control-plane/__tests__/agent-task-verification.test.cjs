/* eslint-disable @typescript-eslint/no-require-imports */
const {
  test,
  assert,
  fs,
  path,
  captureSource,
  fixture,
  root
} = require('./agent-task-fixtures.cjs')

test(
  'real passing task evidence survives restart and report tampering is rejected',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const { owner, request, directory, contract } = fixture()
    const result = await owner.wait(owner.start(request, 'human'))

    assert.equal(result.verificationStatus, 'passed', result.error)
    await owner.close()
    const source = require('../snapshot.cjs')
    const bytes = t.mock.method(source, 'verifyRetainedSnapshotBytes')
    const fingerprint = t.mock.method(source, 'sha256')
    const combined = t.mock.method(source, 'validateSourceSnapshot')
    const modulePath = require.resolve('../agent-task.cjs'),
      saved = require.cache[modulePath]

    Reflect.deleteProperty(require.cache, modulePath)
    const retainedOwner = require('../agent-task.cjs').createTaskOwner

    require.cache[modulePath] = saved
    const reads = t.mock.method(fs, 'readFileSync')

    const open = () =>
      retainedOwner(root, {
        directory,

        getBaseline: () => ({ contract, revision: 1 }),

        available: () => true
      })

    const reopened = open()
    const retainedSource = reopened.sourceFor(
      result.id,
      result.attempts.at(-1).id
    )

    assert.ok(retainedSource)
    assert.equal(
      retainedSource.admission.sourceDigest,
      result.attempts.at(-1).verdict.sourceDigest
    )
    assert.deepEqual(
      retainedSource.admission.runtimeAuthority,
      result.attempts.at(-1).verdict.runtimeAuthority
    )
    assert.equal(bytes.mock.callCount(), 1)
    assert.equal(combined.mock.callCount(), 1)
    const verdict = result.attempts.at(-1).verdict

    assert.equal(
      fingerprint.mock.calls.filter(
        (call) => call.arguments[0] === JSON.stringify(verdict.files)
      ).length,
      0,
      'task does not duplicate combined source full-manifest hashing'
    )
    const sourceRoot = path.join(root, verdict.artifactDirectory, 'source')

    for (const entry of verdict.files) {
      assert.equal(
        reads.mock.calls.filter(
          (call) => call.arguments[0] === path.join(sourceRoot, entry.path)
        ).length,
        1
      )
    }

    reads.mock.resetCalls()
    reopened.get(result.id)
    reopened.list()
    assert.equal(reopened.start(request, 'human'), result.id)
    assert.equal(reads.mock.callCount(), 0)
    assert.equal(bytes.mock.callCount(), 1)
    assert.equal(combined.mock.callCount(), 1)
    assert.equal(reopened.get(result.id).workStatus, 'needs-review')
    assert.equal(reopened.get(result.id).usage.attempts, 1)
    await reopened.close()
    fs.writeFileSync(result.attempts.at(-1).verdict.runner.reportPath, '{}')
    assert.throws(open, /fingerprint/)
  }
)

test(
  'cancelling a real verification settles the owned process and preserves partial changes',
  { skip: process.platform !== 'darwin' },
  async () => {
    const { verifyCandidate } = require('../agent-verifier.cjs')
    let cancellation
    let pid
    const { owner, request } = fixture({
      verify: (options) =>
        verifyCandidate({
          ...options,

          onSpawn: (value) => {
            pid = value
            options.onSpawn(value)
            cancellation = owner.stop(owner.activeId(), 'cancel', 'human')
          }
        })
    })
    const result = await owner.wait(owner.start(request, 'human'))

    await cancellation
    assert.equal(result.phase, 'cancelled')
    assert.equal(result.verificationStatus, 'unknown')
    assert.equal(result.changes.length, 1)
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    await owner.close()
  }
)

test('work admission blocks before capture and rejects source before adapter effects, then gates resume', async (t) => {
  let checks = 0,
    captures = 0,
    operations = 0,
    deny = 'prerequisite'
  const f = fixture({
    checkWork: (_task, snapshot) => {
      checks++
      if (
        deny === 'prerequisite' ||
        (deny === 'source' && snapshot) ||
        deny === 'resume'
      ) {
        throw new Error('Work admission ' + deny)
      }
    },

    capture: (...args) => {
      captures++

      return captureSource(...args)
    },

    adapterFactory: () => ({
      next: async () => {
        operations++

        return { tool: 'shell' }
      }
    })
  })

  t.after(async () => {
    await f.owner.close()
    fs.rmSync(f.directory, { recursive: true, force: true })
  })
  assert.throws(() => f.owner.start(f.request, 'human'), /prerequisite/)
  assert.equal(captures, 0)
  assert.equal(operations, 0)
  deny = 'source'
  assert.throws(() => f.owner.start(f.request, 'human'), /source/)
  assert.equal(captures, 1)
  assert.equal(operations, 0)
  assert.equal(f.owner.list().length, 0)
  deny = null
  const id = f.owner.start(f.request, 'human')

  await f.owner.wait(id)
  assert.equal(captures, 2)
  const attempts = f.owner.get(id).attempts.length
  const priorOperations = operations

  deny = 'resume'
  assert.throws(() => f.owner.resume(id, 'repair', 'human'), /resume/)
  assert.equal(f.owner.get(id).attempts.length, attempts)
  assert.equal(operations, priorOperations)
  assert.ok(checks >= 5)
})
