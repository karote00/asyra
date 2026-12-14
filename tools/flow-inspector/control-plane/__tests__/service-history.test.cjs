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
  root,
  directory,
  referenceFixture,
  pinnedTargetRequest
} = require('./service-fixtures.cjs')

test('source-aware version preparation binds retained bytes and exact current base with one reference admission per lifetime', async (t) => {
  const f = referenceFixture()
  let service = createService(f.repository, { directory: f.runs })
  const verify = t.mock.method(sourceOwner, 'verifyRetainedSource')

  try {
    const record = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )

    assert.equal(record.evidence.status, 'passed')
    const file = path.join(f.repository, f.contract.testFile)
    const original = fs.readFileSync(file)

    fs.chmodSync(file, 0o644)
    fs.writeFileSync(
      file,
      'throw new Error("checkout is not the captured verifier")'
    )
    const review = service.prepareEvolution(
      { attemptId: record.id },
      LOCAL_ACTOR
    )

    assert.equal(
      review.candidate.verificationSource.sourceDigest,
      record.snapshot.digest
    )
    assert.deepEqual(
      review.candidate.verificationSource.descriptor,
      record.snapshot.verificationSource
    )
    assert.equal(verify.mock.callCount(), 1)
    const read = t.mock.method(fs, 'readFileSync')

    for (let i = 0; i < 10; i++) {
      assert.equal(
        service.prepareEvolution({ attemptId: record.id }, LOCAL_ACTOR).id,
        review.id
      )
      service.state()
    }

    assert.equal(read.mock.callCount(), 0)
    read.mock.restore()
    fs.writeFileSync(file, original)
    service.decideEvolution(
      {
        id: review.id,
        decision: 'accept',
        reason: 'Explicit captured version acceptance'
      },
      LOCAL_ACTOR
    )
    const next = service.prepareEvolution({ attemptId: record.id }, LOCAL_ACTOR)

    assert.notEqual(next.id, review.id)
    assert.equal(next.baseRevision, 2)
    assert.equal(verify.mock.callCount(), 1)
    await service.close()
    service = createService(f.repository, { directory: f.runs })
    assert.equal(
      verify.mock.callCount(),
      2,
      'multiple retained version/review references to one attempt read bytes once on restart'
    )
    const resumedRead = t.mock.method(fs, 'readFileSync')

    assert.equal(
      service.prepareEvolution({ attemptId: record.id }, LOCAL_ACTOR).id,
      next.id
    )
    service.state()
    assert.equal(resumedRead.mock.callCount(), 0)
  } finally {
    await service.close()
    fs.rmSync(f.dir, { recursive: true, force: true })
  }
})

test('unavailable retained reference bytes preserve history but cannot authorize a new-base review', async () => {
  const f = referenceFixture()
  let service = createService(f.repository, { directory: f.runs })

  try {
    const record = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )
    const review = service.prepareEvolution(
      { attemptId: record.id },
      LOCAL_ACTOR
    )

    service.decideEvolution(
      {
        id: review.id,
        decision: 'accept',
        reason: 'Explicit reference retention'
      },
      LOCAL_ACTOR
    )
    await service.close()
    fs.rmSync(path.join(f.runs, record.id, 'source', f.contract.configFile))
    service = createService(f.repository, { directory: f.runs })
    assert.equal(service.get(record.id).evidence.status, 'passed')
    assert.equal(service.state().evolution.revision, 2)
    assert.throws(
      () => service.prepareEvolution({ attemptId: record.id }, LOCAL_ACTOR),
      /unavailable|source/i
    )
    assert.equal(service.state().evolution.revision, 2)
  } finally {
    await service.close()
    fs.rmSync(f.dir, { recursive: true, force: true })
  }
})

test('historical candidate preparation remains standalone without a verification reference', async (t) => {
  const dir = directory()
  let service = createService(root, { directory: dir })

  try {
    const record = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )

    await service.close()
    const file = path.join(dir, record.id, 'record.json')
    const historical = JSON.parse(fs.readFileSync(file))

    delete historical.sourceContract
    delete historical.snapshot.runtimeAuthority
    delete historical.runner.identity.runtimeAuthorityFormat
    delete historical.runner.identity.runtimeAuthorityDigest
    delete historical.runner.identity.contractScopeDigest
    delete historical.evidence.runtimeAuthorityFormat
    delete historical.evidence.runtimeAuthorityDigest
    delete historical.evidence.contractScopeDigest
    fs.writeFileSync(file, JSON.stringify(historical))
    const verify = t.mock.method(sourceOwner, 'verifyRetainedSource')

    service = createService(root, { directory: dir })
    const review = service.prepareEvolution(
      { attemptId: record.id },
      LOCAL_ACTOR
    )

    assert.equal(Object.hasOwn(review.candidate, 'verificationSource'), false)
    assert.equal(verify.mock.callCount(), 0)
  } finally {
    await service.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('source-aware attempts with an older no-reference review prepare a new authoritative candidate without rewriting history', async (t) => {
  const dir = directory()
  let service = createService(root, { directory: dir })

  try {
    const record = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )
    const current = service.prepareEvolution(
      { attemptId: record.id },
      LOCAL_ACTOR
    )

    await service.close()
    const file = path.join(dir, 'mapping.json')
    const mapping = JSON.parse(fs.readFileSync(file))
    const candidate = structuredClone(current.candidate)

    delete candidate.verificationSource
    const legacy = {
      ...require('../evolution.cjs').compareVersion(
        mapping.evolution.history,
        candidate
      ),
      candidate,
      attemptId: record.id,
      status: 'pending'
    }

    mapping.evolution.reviews = [legacy]
    fs.writeFileSync(file, JSON.stringify(mapping))
    const verify = t.mock.method(sourceOwner, 'verifyRetainedSource')

    service = createService(root, { directory: dir })
    assert.equal(verify.mock.callCount(), 0)
    const upgraded = service.prepareEvolution(
      { attemptId: record.id },
      LOCAL_ACTOR
    )

    assert.ok(upgraded.candidate.verificationSource)
    assert.notEqual(upgraded.id, legacy.id)
    assert.equal(verify.mock.callCount(), 1)
    const saved = JSON.parse(fs.readFileSync(file))

    assert.deepEqual(saved.evolution.reviews[0], legacy)
    const read = t.mock.method(fs, 'readFileSync')

    assert.equal(
      service.prepareEvolution({ attemptId: record.id }, LOCAL_ACTOR).id,
      upgraded.id
    )
    assert.equal(read.mock.callCount(), 0)
  } finally {
    await service.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('service supplies exact old-base reviewed pairs and separates historical targets from current byte availability', async (t) => {
  const f = referenceFixture()
  let service = createService(f.repository, { directory: f.runs })

  try {
    const record = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )
    const review = service.prepareEvolution(
      { attemptId: record.id },
      LOCAL_ACTOR
    )
    const publicReview = service
      .state()
      .evolution.reviews.find((item) => item.id === review.id)

    assert.equal(publicReview.candidateDigest, review.candidateDigest)
    assert.equal(
      publicReview.candidateContractDigest,
      review.candidate.contract.digest
    )
    service.decideEvolution(
      {
        id: review.id,
        decision: 'accept',
        reason: 'Explicit initial reference version'
      },
      LOCAL_ACTOR
    )
    const request = pinnedTargetRequest(service, review)
    const created = service.decideTarget(request, LOCAL_ACTOR)

    assert.deepEqual(service.getTarget(created.id).targetVerification, {
      reviewId: review.id,
      candidateDigest: review.candidateDigest
    })
    await service.close()
    fs.rmSync(path.join(f.runs, record.id, 'source', f.contract.configFile))
    const compare = t.mock.method(require('../evolution.cjs'), 'compareVersion')
    const verify = t.mock.method(sourceOwner, 'verifyRetainedSource')

    service = createService(f.repository, { directory: f.runs })
    assert.equal(compare.mock.callCount(), 1)
    assert.equal(verify.mock.callCount(), 1)
    const read = t.mock.method(fs, 'readFileSync')

    for (let i = 0; i < 10; i++) {
      assert.deepEqual(service.decideTarget(request, LOCAL_ACTOR), created)
      service.getTarget(created.id)
      service.targets()
    }

    assert.equal(read.mock.callCount(), 0)
    assert.equal(compare.mock.callCount(), 1)
    assert.equal(verify.mock.callCount(), 1)
    assert.throws(
      () =>
        service.decideTarget(pinnedTargetRequest(service, review), LOCAL_ACTOR),
      /unavailable/i
    )
    assert.equal(service.targets().records.length, 1)
  } finally {
    await service.close()
    fs.rmSync(f.dir, { recursive: true, force: true })
  }
})

test('service re-admits every retained version-review owner field and preserves exact rejected historical pins', async () => {
  const dir = directory()
  let service = createService(root, { directory: dir })

  try {
    const record = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )
    const review = service.prepareEvolution(
      { attemptId: record.id },
      LOCAL_ACTOR
    )
    const created = service.decideTarget(
      pinnedTargetRequest(service, review),
      LOCAL_ACTOR
    )

    service.decideEvolution(
      {
        id: review.id,
        decision: 'reject',
        reason: 'Retain target source without accepting it'
      },
      LOCAL_ACTOR
    )
    await service.close()
    service = createService(root, { directory: dir })
    assert.equal(
      service.getTarget(created.id).targetVerification.reviewId,
      review.id
    )
    await service.close()
    const file = path.join(dir, 'mapping.json')
    const original = JSON.parse(fs.readFileSync(file))

    for (const mutate of [
      (value) => {
        value.candidateDigest = '0'.repeat(64)
      },
      (value) => {
        value.baseRevision = 0
      },
      (value) => {
        value.changes = []
      },
      (value) => {
        value.relations = [{ kind: 'invalid' }]
      },
      (value) => {
        value.status = 'accept'
      },
      (value) => {
        value.attemptId = randomUUID()
      }
    ]) {
      const changed = structuredClone(original)

      mutate(changed.evolution.reviews[0])
      fs.writeFileSync(file, JSON.stringify(changed))
      assert.throws(
        () => createService(root, { directory: dir }),
        /review|relation|attempt|version/i
      )
    }

    fs.writeFileSync(file, JSON.stringify(original))
    service = createService(root, { directory: dir })
    assert.equal(
      service.getTarget(created.id).targetVerification.candidateDigest,
      review.candidateDigest
    )
  } finally {
    await service.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('target review admission is detached from the candidate returned to a direct preparation caller', async () => {
  const dir = directory()
  const service = createService(root, { directory: dir })

  try {
    const record = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )
    const review = service.prepareEvolution(
      { attemptId: record.id },
      LOCAL_ACTOR
    )
    const digest = review.candidateDigest

    review.candidate.verificationSource = null
    const created = service.decideTarget(
      pinnedTargetRequest(service, review),
      LOCAL_ACTOR
    )

    assert.equal(
      service.getTarget(created.id).targetVerification.candidateDigest,
      digest
    )
  } finally {
    await service.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('service pins exact accepted history independently of legacy mapping revision and later same-contract configuration versions', async () => {
  const f = referenceFixture()
  let service = createService(f.repository, { directory: f.runs })

  try {
    await service.close()
    const mappingFile = path.join(f.runs, 'mapping.json')
    const legacy = JSON.parse(fs.readFileSync(mappingFile))

    legacy.revision = 5
    delete legacy.evolution
    fs.writeFileSync(mappingFile, JSON.stringify(legacy))
    service = createService(f.repository, { directory: f.runs })
    assert.equal(service.state().evolution.revision, 1)
    const first = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )
    const firstReview = service.prepareEvolution(
      { attemptId: first.id },
      LOCAL_ACTOR
    )
    const firstRequest = {
      ...pinnedTargetRequest(service, firstReview),
      acceptedBaseline: { revision: 5, contractDigest: f.contract.digest }
    }
    const firstTarget = service.decideTarget(firstRequest, LOCAL_ACTOR)

    assert.deepEqual(service.getTarget(firstTarget.id).acceptedVersion, {
      revision: 1,
      contractDigest: f.contract.digest
    })
    assert.equal(service.getTarget(firstTarget.id).acceptedBaseline.revision, 5)

    const config = path.join(f.repository, f.contract.configFile)

    fs.chmodSync(config, 0o644)
    fs.appendFileSync(
      config,
      '\n// explicit new accepted configuration bytes\n'
    )
    const second = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )

    assert.equal(second.evidence.status, 'passed')
    assert.notEqual(
      first.snapshot.configurationDigest,
      second.snapshot.configurationDigest
    )
    const secondReview = service.prepareEvolution(
      { attemptId: second.id },
      LOCAL_ACTOR
    )

    service.decideEvolution(
      {
        id: secondReview.id,
        decision: 'accept',
        reason: 'Explicit new accepted verifier'
      },
      LOCAL_ACTOR
    )
    const secondRequest = {
      ...pinnedTargetRequest(service, secondReview),
      acceptedBaseline: { revision: 6, contractDigest: f.contract.digest }
    }
    const secondTarget = service.decideTarget(secondRequest, LOCAL_ACTOR)

    assert.equal(service.getTarget(secondTarget.id).acceptedVersion.revision, 2)
    await service.close()
    service = createService(f.repository, { directory: f.runs })
    assert.equal(service.getTarget(firstTarget.id).acceptedVersion.revision, 1)
    assert.equal(service.getTarget(secondTarget.id).acceptedVersion.revision, 2)
    assert.deepEqual(
      service.decideTarget(firstRequest, LOCAL_ACTOR),
      firstTarget
    )
    await service.close()

    // Prior consumers retained neither copy; reopening must not upgrade them.
    const targetsFile = path.join(f.runs, 'targets.json')
    const targets = JSON.parse(fs.readFileSync(targetsFile))

    delete targets.records[0].acceptedVersion
    delete targets.records[0].history[0].acceptedVersion
    fs.writeFileSync(targetsFile, JSON.stringify(targets))
    service = createService(f.repository, { directory: f.runs })
    assert.equal(
      Object.hasOwn(service.getTarget(firstTarget.id), 'acceptedVersion'),
      false
    )
    assert.equal(service.getTarget(secondTarget.id).acceptedVersion.revision, 2)
  } finally {
    await service.close()
    fs.rmSync(f.dir, { recursive: true, force: true })
  }
})
