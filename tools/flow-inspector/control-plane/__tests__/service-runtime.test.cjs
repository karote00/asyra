/* global fetch */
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
  createFullRuntimeFixture,
  root,
  assessmentFixture
} = require('./service-fixtures.cjs')

test('full runtime fixture negative scenarios fail only the declared owner obligations', async () => {
  const fixture = createFullRuntimeFixture(
    root,
    path.join(root, 'tmp/flow-inspector/full-runtime-negative-tests')
  )

  try {
    for (const [kind, ref] of [
      ['accepted', fixture.refs.base],
      ['target', fixture.refs.integrated]
    ]) {
      fixture.checkout(ref)
      fixture.installContract(kind)
      const service = createService(fixture.repository, {
        directory: path.join(fixture.repository, 'negative-' + kind)
      })

      try {
        const contract = service.state().contract
        const result = await service.wait(
          service.start(
            { scenario: contract.defaultNegativeScenario },
            LOCAL_ACTOR
          )
        )

        assert.equal(result.evidence.status, 'failed')
        assert.deepEqual(
          result.evidence.cases
            .filter((item) => item.status === 'failed')
            .map((item) => item.id)
            .sort(),
          [...contract.negativeCaseIds].sort()
        )
        assert.deepEqual(result.evidence.issues, [])
      } finally {
        await service.close()
      }
    }
  } finally {
    fs.rmSync(fixture.repository, { recursive: true, force: true })
  }
})

test('complete offline candidate proof remains eligible until exact authorized target baseline acceptance commits atomically', async (t) => {
  const f = await assessmentFixture()
  let service = f.service

  try {
    const target = service.getTarget(f.request.targetId)
    const reviewId = target.targetVerification.reviewId
    const beforeGeneric = JSON.stringify(service.state())

    assert.throws(
      () =>
        service.decideEvolution(
          {
            id: reviewId,
            decision: 'accept',
            reason: 'Must not bypass target assessment'
          },
          LOCAL_ACTOR
        ),
      /target assessment/i
    )
    assert.equal(JSON.stringify(service.state()), beforeGeneric)
    const assessment = await service.waitTargetAssessment(
      service.startTargetAssessment(f.request, LOCAL_ACTOR)
    )

    assert.equal(assessment.result.format, 3)
    assert.equal(assessment.result.targetContract.status, 'passed')
    assert.equal(assessment.projection.eligible, true)
    const requestId = randomUUID()
    const request = {
      targetId: target.id,
      assessmentId: assessment.id,
      requestId,
      reason: 'Accept complete owner-produced offline integration',
      retirement: []
    }
    const canonicalRequest = {
      requestId,
      targetId: target.id,
      assessmentId: assessment.id,
      reason: request.reason,
      retirement: []
    }
    const mappingFile = path.join(f.runs, 'mapping.json')
    const diskBefore = fs.readFileSync(mappingFile, 'utf8')
    const liveBefore = JSON.stringify(service.state())
    const rename = fs.renameSync
    let fail = true
    const write = t.mock.method(fs, 'renameSync', (from, to) => {
      if (fail && to === mappingFile) {
        fail = false
        throw new Error('Injected mapping rename failure')
      }

      return rename(from, to)
    })

    assert.throws(
      () => service.acceptTargetBaseline(request, LOCAL_ACTOR),
      /rename failure/
    )
    assert.equal(fs.readFileSync(mappingFile, 'utf8'), diskBefore)
    assert.equal(JSON.stringify(service.state()), liveBefore)
    write.mock.restore()
    const accepted = service.acceptTargetBaseline(request, LOCAL_ACTOR)

    assert.equal(accepted.targetId, target.id)
    assert.equal(accepted.assessmentId, assessment.id)
    assert.equal(accepted.resultingVersionRevision, 3)
    assert.equal(accepted.resultingBaseline.revision, 3)
    assert.equal(service.contract().digest, target.targetRevision)
    assert.equal(
      service.getTargetAssessment(assessment.id).projection.current,
      false
    )
    assert.deepEqual(
      service.state().evolution.decisions.at(-1).targetAcceptance,
      accepted.reference
    )
    assert.deepEqual(
      service.acceptTargetBaseline(canonicalRequest, LOCAL_ACTOR),
      accepted
    )
    assert.throws(
      () =>
        service.acceptTargetBaseline(canonicalRequest, {
          id: LOCAL_ACTOR.id,
          capabilities: []
        }),
      /authorized/
    )
    await service.close()
    service = createService(f.repository, { directory: f.runs })
    const reads = t.mock.method(sourceOwner, 'verifyRetainedSnapshotBytes')

    assert.deepEqual(
      service.acceptTargetBaseline(canonicalRequest, LOCAL_ACTOR),
      accepted
    )
    assert.equal(reads.mock.callCount(), 0)
    assert.equal(service.contract().digest, target.targetRevision)
    await service.close()
    const mapping = JSON.parse(fs.readFileSync(mappingFile, 'utf8'))

    mapping.evolution.history.decisions.at(
      -1
    ).targetAcceptance.source.runtimeSourceDigest = '0'.repeat(64)
    fs.writeFileSync(mappingFile, JSON.stringify(mapping))
    assert.throws(
      () => createService(f.repository, { directory: f.runs }),
      /target acceptance/i
    )
  } finally {
    await service.close()
    fs.rmSync(f.dir, { recursive: true, force: true })
  }
})

test('assessment formats preserve legacy history without downgrade acceptance authority', async () => {
  const f = await assessmentFixture(false)
  let service = f.service
  const assessment = await service.waitTargetAssessment(
    service.startTargetAssessment(f.request, LOCAL_ACTOR)
  )
  const request = {
    requestId: randomUUID(),
    targetId: f.request.targetId,
    assessmentId: assessment.id,
    reason: 'Attempt legacy acceptance',
    retirement: []
  }
  const file = path.join(f.runs, 'target-assessments.json')

  try {
    await service.close()
    const original = JSON.parse(fs.readFileSync(file, 'utf8'))
    const legacy = structuredClone(original)

    legacy.format = 1
    legacy.records[0].format = 1
    legacy.records[0].result.format = 1
    legacy.records[0].roles.accepted = structuredClone(
      legacy.records[0].roles.target
    )
    legacy.records[0].slots[0].role = 'accepted'
    legacy.records[0].result.accepted = structuredClone(
      legacy.records[0].result.targetContract
    )
    const producerPath = path.join(
      f.runs,
      legacy.records[0].slots[0].id,
      'record.json'
    )
    const producerBytes = fs.readFileSync(producerPath)
    const historicalProducer = JSON.parse(producerBytes)

    historicalProducer.targetProof.request.role = 'accepted'
    fs.writeFileSync(producerPath, JSON.stringify(historicalProducer))
    delete legacy.records[0].result.targetContract
    fs.writeFileSync(file, JSON.stringify(legacy))
    service = createService(f.repository, { directory: f.runs })
    assert.equal(
      Object.hasOwn(
        service.getTargetAssessment(assessment.id).result,
        'targetContract'
      ),
      false
    )
    assert.throws(
      () => service.acceptTargetBaseline(request, LOCAL_ACTOR),
      /format 2|assessment/i
    )
    await service.close()
    fs.writeFileSync(producerPath, producerBytes)
    for (const mutate of [
      (saved) => delete saved.records[0].format,
      (saved) => {
        saved.records[0].format = 1
        saved.records[0].result.format = 1
        saved.records[0].result.targetContract = { status: 'passed' }
      },
      (saved) => {
        saved.records[0].format = 2
        saved.records[0].result.format = 2
        delete saved.records[0].result.targetContract
      }
    ]) {
      const invalid = structuredClone(original)

      mutate(invalid)
      fs.writeFileSync(file, JSON.stringify(invalid))
      assert.throws(
        () => createService(f.repository, { directory: f.runs }),
        /assessment|format/i
      )
    }
  } finally {
    if (service) {
      await service.close().catch(() => undefined)
    }

    fs.rmSync(f.dir, { recursive: true, force: true })
  }
})

test('current offline assessment admits exact dependent work and survives restart without accepting the baseline', async (t) => {
  const f = await assessmentFixture(false, {}, true)
  let service = f.service,
    server

  try {
    const assessment = await service.waitTargetAssessment(
      service.startTargetAssessment(f.request, LOCAL_ACTOR)
    )

    assert.equal(assessment.result.targetContract.status, 'passed')
    assert.equal(assessment.result.works[1].status, 'passed')
    assert.equal(assessment.result.works[1].prerequisites.status, 'passed')
    const work = f.targetRequest.works[1]
    const target = service.getTarget(f.request.targetId)
    const taskId = randomUUID()
    const request = {
      action: 'admit',
      targetId: target.id,
      expectedRevision: target.revision,
      requestId: randomUUID(),
      reason: 'Consume retained offline prerequisite evidence',
      workId: work.id,
      taskId,
      assessmentId: assessment.id
    }

    assert.throws(
      () =>
        service.decideTarget(
          { ...request, assessmentId: randomUUID() },
          LOCAL_ACTOR
        ),
      /assessment/i
    )
    assert.throws(
      () =>
        service.decideTarget(
          { ...request, sourceAttemptId: f.request.sourceAttemptId },
          LOCAL_ACTOR
        ),
      /source|assessment/i
    )
    assert.equal(service.getTarget(target.id).history.length, target.revision)
    await service.close()
    const { startServer } = require('../server.cjs')
    const { main } = require('../cli.cjs')

    server = await startServer(f.repository, {
      url: 'http://127.0.0.1:0',
      serviceOptions: { directory: f.runs }
    })
    service = server.service
    const assessor = require('../target-evidence.cjs')
    const assess = t.mock.method(assessor, 'assessTargetSource')
    const validate = t.mock.method(sourceOwner, 'validateSourceSnapshot')
    const baseline = service.state().mapping
    const input = path.join(f.repository, 'offline-admission-request.json')

    fs.writeFileSync(input, JSON.stringify(request))
    const messages = []

    await main(
      [
        '--url',
        server.origin,
        'target-decide',
        path.relative(f.repository, input)
      ],
      {
        repositoryRoot: f.repository,

        write: (value) => messages.push(value)
      }
    )
    fs.rmSync(input)
    const admitted = JSON.parse(messages.join(''))

    assert.equal(assess.mock.callCount(), 0)
    assert.equal(validate.mock.callCount(), 0)
    assert.equal(admitted.decision.admission.assessmentId, assessment.id)
    assert.deepEqual(admitted.decision.admission.source, {
      digest: assessment.runtime.sourceDigest,
      head: assessment.runtime.head
    })
    assert.equal(service.getTarget(target.id).status, 'pending')
    assert.equal(service.getTarget(target.id).works[1].status, 'pending')
    assert.equal(
      service.getTarget(target.id).works[1].prerequisites[0].status,
      'passed'
    )
    assert.deepEqual(service.state().mapping, baseline)
    const api = await fetch(server.origin + '/api/targets/' + target.id).then(
      (response) => response.json()
    )

    assert.deepEqual(api, service.getTarget(target.id))
    assert.equal(api.works[1].prerequisites[0].status, 'passed')
    assess.mock.restore()
    validate.mock.restore()
    await server.close()
    server = null
    service = createService(f.repository, {
      directory: f.runs
    })
    const restored = service.getTarget(target.id)

    assert.equal(restored.history.at(-1).admission.assessmentId, assessment.id)
    assert.equal(restored.history.at(-1).admission.taskId, taskId)
    assert.equal(restored.status, 'pending')
    assert.deepEqual(service.state().mapping, baseline)
  } finally {
    if (server) {
      await server.close()
    } else {
      await service.close()
    }

    fs.rmSync(f.dir, { recursive: true, force: true })
  }
})
