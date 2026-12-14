/* eslint-disable @typescript-eslint/no-require-imports */
const {
  test,
  assert,
  fs,
  path,
  randomUUID,
  fixture,
  root
} = require('./agent-task-fixtures.cjs')

test(
  'task private sources preserve real failed outcomes without report reads and retire exact attempt availability',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const f = fixture()
    let reopened

    try {
      f.request.scenario = 'regression'
      const failed = await f.owner.wait(f.owner.start(f.request, 'human'))

      assert.equal(failed.verificationStatus, 'failed', failed.error)
      const attempt = failed.attempts.at(-1)
      const live = f.owner.sourceFor(failed.id, attempt.id)

      assert.ok(live)
      assert.equal(live.taskId, failed.id)
      assert.equal(live.admission.attemptId, attempt.id)
      assert.equal(live.admission.repository, fs.realpathSync(root))
      assert.equal(live.admission.sourceDigest, attempt.verdict.sourceDigest)
      assert.deepEqual(
        live.admission.runtimeAuthority,
        attempt.verdict.runtimeAuthority
      )
      assert.ok(Object.isFrozen(live.admission.runtimeAuthority))
      assert.ok(Object.isFrozen(live.admission.executionSource))
      assert.equal(f.owner.sourceFor(failed.id, randomUUID()), null)
      await f.owner.close()
      assert.equal(f.owner.sourceFor(failed.id, attempt.id), null)
      fs.unlinkSync(attempt.verdict.runner.reportPath)
      const evidence = require('../evidence.cjs')
      const assess = t.mock.method(evidence, 'assessSourceEvidence')
      const source = require('../snapshot.cjs')
      const combined = t.mock.method(source, 'validateSourceSnapshot')
      const bytes = t.mock.method(source, 'verifyRetainedSnapshotBytes')
      const modulePath = require.resolve('../agent-task.cjs')
      const saved = require.cache[modulePath]

      Reflect.deleteProperty(require.cache, modulePath)
      const retainedOwner = require('../agent-task.cjs').createTaskOwner

      require.cache[modulePath] = saved
      const reads = t.mock.method(fs, 'readFileSync')

      const open = () =>
        retainedOwner(root, {
          directory: f.directory,

          getBaseline: () => ({ contract: f.contract, revision: 1 }),

          available: () => true
        })

      reopened = open()
      assert.deepEqual(
        reopened.get(failed.id),
        JSON.parse(JSON.stringify(failed))
      )
      assert.deepEqual(reopened.sourceFor(failed.id, attempt.id), live)
      assert.equal(assess.mock.callCount(), 0)
      assert.equal(combined.mock.callCount(), 1)
      assert.equal(bytes.mock.callCount(), 1)
      assert.equal(
        reads.mock.calls.filter(
          (call) => call.arguments[0] === attempt.verdict.runner.reportPath
        ).length,
        0
      )
      for (const entry of attempt.verdict.files) {
        assert.equal(
          reads.mock.calls.filter(
            (call) =>
              call.arguments[0] === path.join(live.sourceRoot, entry.path)
          ).length,
          1
        )
      }

      reads.mock.resetCalls()
      assert.equal(reopened.start(f.request, 'human'), failed.id)
      reopened.get(failed.id)
      reopened.list()
      assert.strictEqual(
        reopened.sourceFor(failed.id, attempt.id),
        reopened.sourceFor(failed.id, attempt.id)
      )
      assert.equal(reads.mock.callCount(), 0)
      await reopened.close()
      reopened = null
      const bootstrap = path.join(
        live.sourceRoot,
        attempt.verdict.executionSource.roles.bootstrap
      )

      fs.chmodSync(bootstrap, 0o600)
      fs.appendFileSync(bootstrap, '\n// altered retained bytes\n')
      reopened = open()
      assert.deepEqual(
        reopened.get(failed.id),
        JSON.parse(JSON.stringify(failed))
      )
      assert.equal(reopened.sourceFor(failed.id, attempt.id), null)
    } finally {
      await reopened?.close()
      await f.owner.close()
    }
  }
)

test('legacy verify injection cannot publish task source authority', async () => {
  const f = fixture({
    verify: async () => ({
      evidence: { status: 'unknown' },
      source: { forged: true }
    })
  })

  try {
    const record = await f.owner.wait(f.owner.start(f.request, 'human'))

    assert.equal(record.phase, 'completed')
    assert.equal(f.owner.sourceFor(record.id, record.attempts.at(-1).id), null)
  } finally {
    await f.owner.close()
  }
})

test(
  'task source requires exact runtime authority equality with the retained verdict',
  { skip: process.platform !== 'darwin' },
  async () => {
    const { produceCandidateProof } = require('../agent-verifier.cjs')
    const f = fixture({
      produce: async (options) => {
        const produced = await produceCandidateProof(options)

        return {
          verdict: produced.verdict,
          source: {
            ...produced.source,
            runtimeAuthority: {
              ...produced.source.runtimeAuthority,
              digest: '0'.repeat(64)
            }
          }
        }
      }
    })

    try {
      const id = f.owner.start(f.request, 'human')

      await assert.rejects(f.owner.wait(id), /task source identity/i)
      assert.equal(
        f.owner.sourceFor(id, f.owner.get(id).attempts.at(-1).id),
        null
      )
    } finally {
      await f.owner.close().catch(() => undefined)
    }
  }
)

test(
  'task source publication follows successful persistence and cannot survive a successor or closing settlement',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const { produceCandidateProof } = require('../agent-verifier.cjs')
    let release
    let ready
    let gate = false
    let produced
    const f = fixture({
      produce: async (options) => {
        const result = await produceCandidateProof(options)

        produced = result
        if (gate) {
          ready()
          await new Promise((resolve) => {
            release = resolve
          })
        }

        return result
      }
    })

    try {
      f.request.scenario = 'regression'
      const first = await f.owner.wait(f.owner.start(f.request, 'human'))
      const firstAttempt = first.attempts.at(-1).id
      const source = f.owner.sourceFor(first.id, firstAttempt)

      assert.ok(source)
      const fingerprint = t.mock.method(require('../snapshot.cjs'), 'sha256')
      const reads = t.mock.method(fs, 'readFileSync')

      for (let i = 0; i < 3; i++) {
        assert.strictEqual(f.owner.sourceFor(first.id, firstAttempt), source)
      }

      assert.equal(fingerprint.mock.callCount(), 0)
      assert.equal(reads.mock.callCount(), 0)
      reads.mock.restore()
      fingerprint.mock.restore()
      gate = true
      const waiting = new Promise((resolve) => {
        ready = resolve
      })

      f.owner.resume(first.id, 'repair', 'human')
      assert.equal(f.owner.sourceFor(first.id, firstAttempt), null)
      await waiting
      assert.ok(produced.source)
      const closing = f.owner.close()

      release()
      await closing
      const current = f.owner.get(first.id)

      assert.equal(current.phase, 'interrupted')
      assert.equal(
        f.owner.sourceFor(first.id, current.attempts.at(-1).id),
        null
      )
      assert.equal(f.owner.sourceFor(first.id, firstAttempt), null)
    } finally {
      release?.()
      await f.owner.close()
    }
  }
)

test(
  'task source cannot publish when the completed task save fails',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const { produceCandidateProof } = require('../agent-verifier.cjs')
    let fail = false
    let completedSource
    const f = fixture({
      produce: async (options) => {
        const result = await produceCandidateProof(options)

        completedSource = result.source
        fail = true

        return result
      }
    })
    const rename = fs.renameSync
    const mocked = t.mock.method(fs, 'renameSync', (from, to) => {
      if (
        fail &&
        to === path.join(f.directory, f.request.requestId, 'task.json')
      ) {
        throw new Error('completed-save-failure')
      }

      return rename(from, to)
    })

    try {
      const id = f.owner.start(f.request, 'human')

      await assert.rejects(f.owner.wait(id), /completed-save-failure/)
      assert.ok(completedSource)
      assert.equal(
        f.owner.sourceFor(id, f.owner.get(id).attempts.at(-1).id),
        null
      )
    } finally {
      mocked.mock.restore()
      await f.owner.close().catch(() => undefined)
    }
  }
)
