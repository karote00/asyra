/* global fetch */
/* eslint-disable @typescript-eslint/no-require-imports */
const {
  assert,
  fs,
  path,
  test,
  randomUUID,
  createService,
  LOCAL_ACTOR,
  scopedWorkFixture
} = require('./service-fixtures.cjs')

test(
  'scoped review serial lifetime blocks different scope and source mutation while preparation is pending',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    let release,
      entered,
      inspections = 0
    const gate = new Promise((resolve) => {
      release = resolve
    })
    const started = new Promise((resolve) => {
      entered = resolve
    })
    const adapter = {
      repository: 'offline/scoped',
      base: 'main',

      async inspect() {
        inspections++
        entered()
        await gate

        return { baseSha: 'b'.repeat(40), baseTree: 'c'.repeat(40) }
      }
    }
    const f = await scopedWorkFixture(null, adapter)

    try {
      const selection = {
        attemptId: f.task.attempts.at(-1).id,
        assessmentId: f.assessment.id
      }

      for (const invalid of [
        null,
        {},
        { ...selection, extra: true },
        { ...selection, attemptId: null }
      ]) {
        await assert.rejects(
          f.service.prepareScopedReview(f.task.id, invalid, LOCAL_ACTOR),
          /selection/
        )
      }

      const reads = t.mock.method(fs, 'readFileSync')
      const hashPrototype = Object.getPrototypeOf(
        require('node:crypto').createHash('sha256')
      )
      const hashes = t.mock.method(hashPrototype, 'update')
      const maps = t.mock.method(Map.prototype, 'get')
      const preparing = f.service.prepareScopedReview(
        f.task.id,
        selection,
        LOCAL_ACTOR
      )

      await started
      const sourceCalls = maps.mock.calls.filter(
        (call) => call.result?.taskId === f.task.id && call.result?.admission
      )

      assert.equal(sourceCalls.length, 1)
      const same = f.service.prepareScopedReview(
        f.task.id,
        { ...selection },
        LOCAL_ACTOR
      )

      await assert.rejects(
        f.service.prepareScopedReview(
          f.task.id,
          { ...selection, assessmentId: randomUUID() },
          LOCAL_ACTOR
        ),
        /different review/
      )
      await assert.rejects(
        f.service.controlTask(f.task.id, { action: 'revoke' }, LOCAL_ACTOR),
        /review is active/
      )
      assert.throws(
        () => f.service.decideTarget({}, LOCAL_ACTOR),
        /review is active/
      )
      assert.throws(
        () =>
          f.service.startTargetAssessment(
            { ...f.assessmentRequest, requestId: randomUUID() },
            LOCAL_ACTOR
          ),
        /review is active/
      )
      assert.equal(inspections, 1)
      const manifest = path.join(
        f.task.snapshot.sourceRoot,
        'packages/factory/package.json'
      )

      assert.equal(
        reads.mock.calls.filter((call) => call.arguments[0] === manifest)
          .length,
        1
      )
      const manifestIdentity = JSON.stringify(
        f.task.attempts.at(-1).verdict.files
      )

      assert.equal(
        hashes.mock.calls.filter(
          (call) => call.arguments[0] === manifestIdentity
        ).length,
        0
      )
      maps.mock.restore()
      reads.mock.restore()
      hashes.mock.restore()
      release()
      assert.strictEqual(await same, await preparing)
      const preview = f.service.getReview(f.task.id)

      await f.service.controlTask(f.task.id, { action: 'revoke' }, LOCAL_ACTOR)
      await assert.rejects(
        f.service.reviewTask(
          f.task.id,
          {
            action: 'confirm',
            confirm: true,
            previewDigest: preview.previewDigest
          },
          LOCAL_ACTOR
        ),
        /unavailable|stale/
      )
      const historyLookups = t.mock.method(Map.prototype, 'get')
      const historyReads = t.mock.method(fs, 'readFileSync')

      for (let i = 0; i < 3; i++) {
        f.service.getReview(f.task.id)
      }

      assert.equal(
        historyLookups.mock.calls.filter(
          (call) => call.this === sourceCalls[0].this
        ).length,
        0
      )
      assert.equal(historyReads.mock.callCount(), 0)
      historyLookups.mock.restore()
      historyReads.mock.restore()
      assert.strictEqual(f.service.getReview(f.task.id), preview)
      assert.equal(inspections, 1)
    } finally {
      release()
      await f.service.close()
      fs.rmSync(f.dir, { recursive: true, force: true })
    }
  }
)

test(
  'scoped review rejects a non-passing task report redirected outside its fixed attempt location',
  { skip: process.platform !== 'darwin' },
  async () => {
    let inspections = 0
    const adapter = {
      repository: 'offline/scoped',
      base: 'main',

      async inspect() {
        inspections++

        return { baseSha: 'b'.repeat(40), baseTree: 'c'.repeat(40) }
      }
    }
    const f = await scopedWorkFixture(null, adapter)
    let service = f.service

    try {
      await service.close()
      const file = path.join(f.runs, 'tasks', f.task.id, 'task.json')
      const record = JSON.parse(fs.readFileSync(file, 'utf8'))
      const verdict = record.attempts.at(-1).verdict
      const substitute = path.join(f.runs, 'substitute-report.json')

      fs.writeFileSync(substitute, fs.readFileSync(verdict.runner.reportPath))
      verdict.runner.reportPath = substitute
      fs.writeFileSync(file, JSON.stringify(record))
      service = createService(f.repository, {
        directory: f.runs,
        deliveryAdapter: adapter
      })
      await assert.rejects(
        service.prepareScopedReview(
          f.task.id,
          {
            attemptId: record.attempts.at(-1).id,
            assessmentId: f.assessment.id
          },
          LOCAL_ACTOR
        ),
        /report location/
      )
      assert.equal(inspections, 0)
    } finally {
      await service.close()
      fs.rmSync(f.dir, { recursive: true, force: true })
    }
  }
)

test(
  'scoped review HTTP and CLI forward one exact selector to the real service owner without delivery effects',
  { skip: process.platform !== 'darwin' },
  async () => {
    const counts = { inspect: 0, deliver: 0 }
    const adapter = {
      repository: 'offline/scoped-public',
      base: 'main',

      async inspect() {
        counts.inspect++

        return { baseSha: 'b'.repeat(40), baseTree: 'c'.repeat(40) }
      },

      async deliver() {
        counts.deliver++
        throw new Error('Preparation must not deliver')
      }
    }
    const f = await scopedWorkFixture(null, adapter)
    const { startServer } = require('../server.cjs')
    const { main } = require('../cli.cjs')
    let server

    try {
      await f.service.close()
      server = await startServer(f.repository, {
        url: 'http://127.0.0.1:0',
        serviceOptions: { directory: f.runs, deliveryAdapter: adapter }
      })
      const attemptId = f.task.attempts.at(-1).id
      const selection = { attemptId, assessmentId: f.assessment.id }
      const endpoint =
        server.origin + '/api/tasks/' + f.task.id + '/review/scoped'
      const session = await fetch(server.origin + '/api/session').then(
        (response) => response.json()
      )

      const post = (body, authorized = true) =>
        fetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(authorized ? { 'x-proof-capability': session.capability } : {})
          },
          body: JSON.stringify(body)
        })

      assert.equal((await post(selection, false)).status, 403)
      assert.equal(counts.inspect, 0)
      assert.equal((await post({ ...selection, extra: true })).status, 409)
      assert.equal(counts.inspect, 0)
      const response = await post(selection)

      assert.equal(response.status, 200)
      const httpReview = await response.json()

      assert.equal(httpReview.format, 2)
      assert.equal(httpReview.preview.taskId, f.task.id)
      assert.equal(httpReview.preview.attemptId, attemptId)
      assert.equal(httpReview.preview.scopedWork.assessmentId, f.assessment.id)
      assert.equal(httpReview.preview.candidateVerification, 'failed')
      assert.equal(httpReview.preview.scopedWork.work.status, 'passed')
      assert.equal(httpReview.preview.scopedWork.integration.status, 'pending')
      assert.deepEqual(counts, { inspect: 1, deliver: 0 })

      const output = []

      assert.equal(
        await main(
          [
            '--url',
            server.origin,
            'pr-prepare-scoped',
            f.task.id,
            attemptId,
            f.assessment.id
          ],
          {
            repositoryRoot: f.repository,

            write: (value) => output.push(value)
          }
        ),
        0
      )
      const cliReview = JSON.parse(output.join(''))

      assert.equal(cliReview.previewDigest, httpReview.previewDigest)
      assert.deepEqual(
        cliReview.preview.scopedWork,
        httpReview.preview.scopedWork
      )
      assert.deepEqual(counts, { inspect: 2, deliver: 0 })
      await assert.rejects(
        () =>
          main(['--url', server.origin, 'pr-prepare', f.task.id], {
            repositoryRoot: f.repository,

            write: () => undefined
          }),
        /verified/
      )
      assert.deepEqual(counts, { inspect: 2, deliver: 0 })
      const retained = await fetch(
        server.origin + '/api/tasks/' + f.task.id + '/review'
      ).then((value) => value.json())

      assert.equal(retained.previewDigest, httpReview.previewDigest)
      assert.deepEqual(counts, { inspect: 2, deliver: 0 })
    } finally {
      await server?.close()
      await f.service.close()
      fs.rmSync(f.dir, { recursive: true, force: true })
    }
  }
)
