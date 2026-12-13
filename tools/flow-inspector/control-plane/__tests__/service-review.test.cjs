/* eslint-disable @typescript-eslint/no-require-imports */
const {
  assert,
  fs,
  path,
  test,
  randomUUID,
  sourceOwner,
  createService,
  LOCAL_ACTOR,
  scopedWorkFixture
} = require('./service-fixtures.cjs')

test(
  'scoped review prepares and confirms exact real bounded evidence without changing the failed candidate or baseline',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const counts = { inspect: 0, deliver: 0 }
    const adapter = {
      repository: 'offline/scoped-review',
      base: 'main',

      async inspect() {
        counts.inspect++

        return { baseSha: 'b'.repeat(40), baseTree: 'c'.repeat(40) }
      },

      async deliver(preview, checkpoint) {
        counts.deliver++
        await checkpoint('create-branch')

        return {
          number: 1,
          state: 'open',
          headSha: 'd'.repeat(40),
          draft: false
        }
      }
    }
    const f = await scopedWorkFixture(null, adapter)
    let service = f.service
    const attemptId = f.task.attempts.at(-1).id
    const selection = { attemptId, assessmentId: f.assessment.id }
    const baseline = service.state().mapping

    try {
      await assert.rejects(
        service.reviewTask(f.task.id, { action: 'prepare' }, LOCAL_ACTOR),
        /verified/
      )
      let preview = await service.prepareScopedReview(
        f.task.id,
        selection,
        LOCAL_ACTOR
      )

      assert.equal(preview.format, 2)
      assert.equal(preview.preview.candidateVerification, 'failed')
      assert.deepEqual(
        preview.preview.scopedWork,
        service.scopedWorkFor(
          f.task.id,
          attemptId,
          f.assessment.id,
          LOCAL_ACTOR
        )
      )
      assert.match(preview.preview.title, /bounded work/i)
      assert.match(preview.preview.body, /Candidate verification: failed/)
      assert.match(preview.preview.body, /Target integration: pending/)
      assert.doesNotMatch(
        preview.preview.body,
        /Local verification passed the retained obligations/
      )
      assert.equal(counts.deliver, 0)
      const firstPreview = preview
      const secondAssessment = await service.waitTargetAssessment(
        service.startTargetAssessment(
          { ...f.assessmentRequest, requestId: randomUUID() },
          LOCAL_ACTOR
        )
      )

      preview = await service.prepareScopedReview(
        f.task.id,
        { ...selection, assessmentId: secondAssessment.id },
        LOCAL_ACTOR
      )
      assert.notEqual(preview.previewDigest, firstPreview.previewDigest)
      assert.equal(preview.preview.scopedWork.assessmentId, secondAssessment.id)
      await assert.rejects(
        service.reviewTask(
          f.task.id,
          {
            action: 'confirm',
            confirm: true,
            previewDigest: firstPreview.previewDigest
          },
          LOCAL_ACTOR
        ),
        /exact preview/
      )
      assert.equal(counts.deliver, 0)
      const saved = service.getReview(f.task.id)
      const reads = t.mock.method(fs, 'readFileSync')

      assert.strictEqual(service.getReview(f.task.id), saved)
      assert.equal(reads.mock.callCount(), 0)
      reads.mock.restore()
      await service.close()
      service = createService(f.repository, {
        directory: f.runs,
        deliveryAdapter: adapter
      })
      assert.deepEqual(service.getReview(f.task.id), preview)
      const maps = t.mock.method(Map.prototype, 'get')
      const result = await service.reviewTask(
        f.task.id,
        {
          action: 'confirm',
          confirm: true,
          previewDigest: preview.previewDigest
        },
        LOCAL_ACTOR
      )

      assert.equal(
        maps.mock.calls.filter(
          (call) => call.result?.taskId === f.task.id && call.result?.admission
        ).length,
        1
      )
      maps.mock.restore()
      assert.equal(result.state, 'submitted-for-review')
      assert.equal(counts.deliver, 1)
      await assert.rejects(
        service.prepareScopedReview(f.task.id, selection, LOCAL_ACTOR),
        /another scope/
      )
      assert.equal(counts.deliver, 1)
      assert.deepEqual(service.state().mapping, baseline)
      assert.equal(
        service.getTask(f.task.id).attempts.at(-1).verdict.evidence.status,
        'failed'
      )
    } finally {
      await service.close()
      fs.rmSync(f.dir, { recursive: true, force: true })
    }
  }
)

test(
  'scoped review selector is detached before asynchronous preparation begins',
  { skip: process.platform !== 'darwin' },
  async () => {
    const adapter = {
      repository: 'offline/scoped',
      base: 'main',

      async inspect() {
        return { baseSha: 'b'.repeat(40), baseTree: 'c'.repeat(40) }
      }
    }
    const f = await scopedWorkFixture(null, adapter)

    try {
      const selection = {
        attemptId: f.task.attempts.at(-1).id,
        assessmentId: f.assessment.id
      }
      const preparing = f.service.prepareScopedReview(
        f.task.id,
        selection,
        LOCAL_ACTOR
      )

      selection.assessmentId = randomUUID()
      const preview = await preparing

      assert.equal(preview.preview.scopedWork.assessmentId, f.assessment.id)
      const reads = { attemptId: 0, assessmentId: 0 }
      const accessorPreview = await f.service.prepareScopedReview(
        f.task.id,
        {
          get attemptId() {
            reads.attemptId++

            return reads.attemptId === 1 ? selection.attemptId : 'invalid'
          },

          get assessmentId() {
            reads.assessmentId++

            return reads.assessmentId === 1 ? f.assessment.id : randomUUID()
          }
        },
        LOCAL_ACTOR
      )

      assert.deepEqual(reads, { attemptId: 1, assessmentId: 1 })
      assert.equal(accessorPreview.preview.attemptId, selection.attemptId)
      assert.equal(
        accessorPreview.preview.scopedWork.assessmentId,
        f.assessment.id
      )
    } finally {
      await f.service.close()
      fs.rmSync(f.dir, { recursive: true, force: true })
    }
  }
)

test(
  'scoped review durable format rejects removed and partial source identities without legacy downgrade',
  { skip: process.platform !== 'darwin' },
  async () => {
    const adapter = {
      repository: 'offline/scoped',
      base: 'main',

      async inspect() {
        return { baseSha: 'b'.repeat(40), baseTree: 'c'.repeat(40) }
      }
    }
    const f = await scopedWorkFixture(null, adapter)
    let service = f.service

    try {
      const preview = await service.prepareScopedReview(
        f.task.id,
        { attemptId: f.task.attempts.at(-1).id, assessmentId: f.assessment.id },
        LOCAL_ACTOR
      )

      await service.close()
      const file = path.join(f.runs, 'reviews', f.task.id + '.json')
      const mutations = [
        (p) => {
          p.preview.scopedWork.roles.target.reference.descriptor.format = 99
        },
        (p) => {
          p.preview.scopedWork.roles.target.reference.descriptor.files.pop()
        },
        (p) => {
          const producer = p.preview.scopedWork.producers[0]

          producer.reference = {
            ...producer.reference,
            attemptId: randomUUID()
          }
        },

        (p) => {
          delete p.preview.scopedWork.runtime.sourceDigest
        },
        (p) => {
          p.preview.scopedWork.runtime = {}
        },
        (p) => {
          delete p.preview.scopedWork.acceptedVersion.revision
        },
        (p) => {
          p.preview.scopedWork.roles.target.reference = {}
        },
        (p) => {
          p.preview.scopedWork.workBinding.workId = randomUUID()
        },
        (p) => {
          p.preview.scopedWork.runtime.taskId = randomUUID()
        },
        (p) => {
          p.preview.scopedWork.producers = []
        },
        (p) => {
          delete p.preview.scopedWork
        },
        (p) => {
          p.preview.scopedWork = null
        },
        (p) => {
          p.format = 1
        },
        (p) => {
          p.format = null
        },
        (p) => {
          p.format = 99
        }
      ]
      const required = [
        ...[
          'assessmentId',
          'taskId',
          'attemptId',
          'targetId',
          'allocationRevision',
          'workId',
          'workBinding',
          'acceptedBaseline',
          'acceptedVersion',
          'targetVerification',
          'roles',
          'runtime',
          'work',
          'integration',
          'producers'
        ].map((key) => [key]),
        ...[
          'taskId',
          'attemptId',
          'repository',
          'head',
          'sourceDigest',
          'runtimeSourceDigest',
          'runtimeAuthorityFormat',
          'runtimeAuthorityDigest',
          'contractScopeDigest',
          'configurationDigest',
          'verificationSourceDigest',
          'executionSourceDigest',
          'contractDigest',
          'mappingVersion',
          'architectureVersion',
          'lockfileDigest'
        ].map((key) => ['runtime', key]),
        ...['revision', 'contractDigest'].flatMap((key) => [
          ['acceptedBaseline', key],
          ['acceptedVersion', key]
        ]),
        ...['targetId', 'workId', 'admissionId'].map((key) => [
          'workBinding',
          key
        ]),
        ...['reviewId', 'candidateDigest'].map((key) => [
          'targetVerification',
          key
        ]),
        ...['target'].flatMap((role) => [
          ...[
            'slotId',
            'contractDigest',
            'verificationSourceDigest',
            'reference'
          ].map((key) => ['roles', role, key]),
          ...[
            'attemptId',
            'repository',
            'head',
            'sourceDigest',
            'configurationDigest',
            'descriptor'
          ].map((key) => ['roles', role, 'reference', key]),
          ...[
            'format',
            'contractDigest',
            'mappingVersion',
            'architectureVersion',
            'roles',
            'files',
            'digest'
          ].map((key) => ['roles', role, 'reference', 'descriptor', key]),
          ...['manifest', 'architecture', 'spec', 'test', 'configuration'].map(
            (key) => ['roles', role, 'reference', 'descriptor', 'roles', key]
          )
        ]),
        ...[
          'id',
          'roles',
          'contractDigest',
          'verificationSourceDigest',
          'reference',
          'sourceDigest',
          'configurationDigest',
          'runtimeSourceDigest',
          'executionSourceDigest',
          'runtimeAuthorityFormat',
          'runtimeAuthorityDigest',
          'contractScopeDigest'
        ].map((key) => ['producers', 0, key])
      ]
      const changes = mutations.map((mutate, index) => ({
        name: 'identity mutation ' + index,
        mutate
      }))

      for (const keys of required) {
        changes.push({
          name: keys.join('.'),

          mutate(value) {
            let parent = value.preview.scopedWork

            for (const key of keys.slice(0, -1)) {
              parent = parent[key]
            }

            Reflect.deleteProperty(parent, keys.at(-1))
          }
        })
      }

      changes.push({
        name: 'aliased role paths',

        mutate(value) {
          const roles =
            value.preview.scopedWork.roles.target.reference.descriptor.roles

          roles.test = roles.configuration
        }
      })
      changes.push({
        name: 'uncanonical producer roles',

        mutate(value) {
          value.preview.scopedWork.producers[0].roles.push('accepted')
        }
      })
      const { createReviewOwner } = require('../pr-review.cjs')

      for (const { name, mutate } of changes) {
        const value = structuredClone(preview)

        mutate(value)
        value.previewDigest = sourceOwner.sha256(JSON.stringify(value.preview))
        fs.writeFileSync(file, JSON.stringify(value))
        assert.throws(
          () =>
            createReviewOwner(f.repository, { directory: path.dirname(file) }),
          /scoped|format|identity/i,
          name
        )
      }

      fs.writeFileSync(file, JSON.stringify(preview))
      service = createService(f.repository, {
        directory: f.runs,
        deliveryAdapter: adapter
      })
      assert.deepEqual(service.getReview(f.task.id), preview)
    } finally {
      await service.close()
      fs.rmSync(f.dir, { recursive: true, force: true })
    }
  }
)
