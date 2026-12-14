/* global fetch */
/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const { randomUUID } = require('node:crypto')
const evidenceOwner = require('../evidence.cjs')
const sourceOwner = require('../snapshot.cjs')
const { createService, LOCAL_ACTOR } = require('../service.cjs')
const { createFullRuntimeFixture } = require('./full-runtime-fixture.cjs')
const { startServer } = require('../server.cjs')
const { main: runCli } = require('../cli.cjs')
const root = path.resolve(__dirname, '../../../..')
const parent = path.join(root, 'tmp/flow-inspector/service-tests')

const directory = () => {
  fs.mkdirSync(parent, { recursive: true })

  return fs.mkdtempSync(path.join(parent, 'store-'))
}

function referenceFixture() {
  const dir = directory()
  const contract = require('../contracts.cjs').loadContract(root)
  const snapshot = sourceOwner.captureSource(
    root,
    path.join(dir, 'initial'),
    contract
  )
  const repository = snapshot.sourceRoot

  return { dir, contract, repository, runs: path.join(repository, 'runs') }
}

function pinnedTargetRequest(service, review, requestId = randomUUID()) {
  const contract = service.contract()
  const flow = contract.flows[0]

  return {
    action: 'create',
    requestId,
    expectedRevision: 0,
    reason: 'Bind the exact reviewed verification source',
    flowId: flow.id,
    targetRevision: contract.digest,
    targetReviewId: review.id,
    acceptedBaseline: {
      revision: service.state().evolution.revision,
      contractDigest: contract.digest
    },
    objective: 'Develop the frozen reviewed flow',
    works: [],
    pending: contract.cases
      .filter((item) => item.flowId === flow.id)
      .map((item) => item.id)
  }
}

async function assessmentFixture(
  distinct = true,
  agentOptions = {},
  dependent = false
) {
  const f = referenceFixture()
  const service = createService(f.repository, {
    directory: f.runs,
    agentOptions
  })
  const privateModule = path.join(
    f.repository,
    'packages/factory/src/retired-proof-helper.ts'
  )
  const proofFile = path.join(f.repository, f.contract.testFile)
  const currentProof = fs.readFileSync(proofFile, 'utf8')

  if (distinct === 'retired-private-module') {
    fs.writeFileSync(privateModule, 'export const version = 1\n')
    fs.chmodSync(proofFile, 0o600)
    fs.writeFileSync(
      proofFile,
      "import '../retired-proof-helper'\n" + currentProof
    )
  }

  const accepted = await service.wait(
    service.start({ mode: 'candidate' }, LOCAL_ACTOR)
  )
  const acceptedReview = service.prepareEvolution(
    { attemptId: accepted.id },
    LOCAL_ACTOR
  )

  service.decideEvolution(
    {
      id: acceptedReview.id,
      decision: 'accept',
      reason: 'Accept retained assessment fixture'
    },
    LOCAL_ACTOR
  )
  let source = accepted,
    review = acceptedReview

  if (distinct) {
    if (distinct === 'retired-private-module') {
      fs.rmSync(privateModule)
      fs.writeFileSync(proofFile, currentProof)
    }

    const config = path.join(f.repository, f.contract.configFile)

    fs.chmodSync(config, 0o600)
    fs.appendFileSync(config, '\n// Distinct assessment verifier\n')
    if (distinct === 'failure') {
      const assertions = path.join(f.repository, f.contract.testFile)
      const bytes = fs.readFileSync(assertions, 'utf8')

      fs.chmodSync(assertions, 0o600)
      fs.writeFileSync(
        assertions,
        bytes.replace(
          'expect(deferred.history).toBe(1)',
          'expect(deferred.history).toBe(2)'
        )
      )
    }

    source = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )
    review = service.prepareEvolution({ attemptId: source.id }, LOCAL_ACTOR)
  }

  const request = pinnedTargetRequest(service, review)
  const obligations = review.candidate.contract.cases.filter(
    (item) => item.flowId === request.flowId
  )

  request.works = obligations.map((item) => ({
    id: randomUUID(),
    title: item.id,
    stepId: item.stepId,
    obligationIds: [item.id],
    scope: 'Prove assigned obligation',
    allowedFiles: ['packages/factory/src/data-transact.ts'],
    prerequisites: []
  }))
  if (dependent) {
    request.works[1].prerequisites = [
      {
        workId: request.works[0].id,
        handoff: 'Use the assessed upstream offline behavior'
      }
    ]
  }

  request.pending = []
  const target = service.decideTarget(request, LOCAL_ACTOR)

  return {
    ...f,
    service,
    targetRequest: request,
    acceptedProofId: accepted.id,
    privateModule,
    request: {
      requestId: randomUUID(),
      targetId: target.id,
      allocationRevision: 1,
      sourceAttemptId: source.id
    }
  }
}

async function fullRuntimeServiceEvidence() {
  const fixture = createFullRuntimeFixture(
    root,
    path.join(root, 'tmp/flow-inspector/full-runtime-service-tests')
  )
  const runs = path.join(fixture.repository, 'runs')
  let service, server

  try {
    fixture.checkout(fixture.refs.base)
    fixture.installContract('accepted')
    service = createService(fixture.repository, { directory: runs })
    const acceptedSource = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )

    assert.equal(acceptedSource.evidence.status, 'passed')
    const acceptedReview = service.prepareEvolution(
      { attemptId: acceptedSource.id },
      LOCAL_ACTOR
    )

    service.decideEvolution(
      {
        id: acceptedReview.id,
        decision: 'accept',
        reason: 'Pin the real accepted full-runtime verifier'
      },
      LOCAL_ACTOR
    )

    fixture.checkout(fixture.refs.integrated)
    fixture.installContract('target')
    const targetSource = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )

    assert.equal(targetSource.evidence.status, 'passed')
    const targetReview = service.prepareEvolution(
      { attemptId: targetSource.id },
      LOCAL_ACTOR
    )
    const targetContract = targetReview.candidate.contract
    const byStep = new Map(
      targetContract.cases.map((item) => [item.id, item.stepId])
    )
    const factoryWork = {
      id: randomUUID(),
      title: 'Factory runtime contribution',
      stepId: byStep.get('runtime.factory'),
      obligationIds: ['runtime.factory'],
      scope: 'Prove the captured Factory public behavior.',
      allowedFiles: ['packages/factory/src/index.ts'],
      prerequisites: []
    }
    const collaborationWork = {
      id: randomUUID(),
      title: 'Collaboration runtime contribution',
      stepId: byStep.get('runtime.collaboration'),
      obligationIds: ['runtime.collaboration'],
      scope: 'Prove the captured Collaboration public behavior.',
      allowedFiles: ['packages/collaboration/src/process.ts'],
      prerequisites: [
        {
          workId: factoryWork.id,
          handoff: 'Consume the Factory contribution from the same source.'
        }
      ]
    }
    const uiWork = {
      id: randomUUID(),
      title: 'UI Context runtime integration',
      stepId: byStep.get('runtime.ui-context'),
      obligationIds: ['runtime.ui-context', 'runtime.integration'],
      scope: 'Prove UI Context and the complete one-source integration.',
      allowedFiles: ['packages/ui-context/src/property-registry.ts'],
      prerequisites: [
        {
          workId: collaborationWork.id,
          handoff:
            'Consume the Collaboration contribution from the same source.'
        }
      ]
    }
    const created = service.decideTarget(
      {
        action: 'create',
        requestId: randomUUID(),
        expectedRevision: 0,
        reason: 'Create the reviewed full-runtime delivery target',
        flowId: targetContract.flows[0].id,
        targetRevision: targetContract.digest,
        targetReviewId: targetReview.id,
        acceptedBaseline: {
          revision: service.state().mapping.revision,
          contractDigest: service.contract().digest
        },
        objective: 'Deliver all three public runtime contributions.',
        works: [factoryWork, collaborationWork],
        pending: ['runtime.ui-context', 'runtime.integration']
      },
      LOCAL_ACTOR
    )

    assert.throws(
      () =>
        service.startTargetAssessment(
          {
            requestId: randomUUID(),
            targetId: created.id,
            allocationRevision: 1,
            sourceAttemptId: targetSource.id,
            pullRequest: {
              state: 'open',
              head: targetSource.snapshot.head,
              checks: 'passed'
            }
          },
          LOCAL_ACTOR
        ),
      /Invalid/
    )
    assert.equal(service.targetAssessments().length, 0)

    assert.deepEqual(service.getTarget(created.id).pending, [
      'runtime.ui-context',
      'runtime.integration'
    ])

    service.decideTarget(
      {
        action: 'revise',
        targetId: created.id,
        requestId: randomUUID(),
        expectedRevision: 1,
        reason: 'Add the final UI Context integration commitment',
        objective: 'Deliver all three public runtime contributions.',
        works: [factoryWork, collaborationWork, uiWork],
        pending: []
      },
      LOCAL_ACTOR
    )

    const assess = async (ref) => {
      fixture.checkout(ref)
      fixture.installContract('target')
      const source = await service.wait(
        service.start({ mode: 'candidate' }, LOCAL_ACTOR)
      )
      const assessment = await service.waitTargetAssessment(
        service.startTargetAssessment(
          {
            requestId: randomUUID(),
            targetId: created.id,
            allocationRevision: 2,
            sourceAttemptId: source.id
          },
          LOCAL_ACTOR
        )
      )

      return { source, assessment }
    }

    const integrationRegression = await assess(
      fixture.refs.integrationRegression
    )

    assert.deepEqual(
      integrationRegression.assessment.result.targetContract.cases.map(
        (item) => [item.id, item.status]
      ),
      [
        ['runtime.factory', 'passed'],
        ['runtime.collaboration', 'passed'],
        ['runtime.ui-context', 'passed'],
        ['runtime.integration', 'failed']
      ]
    )
    assert.equal(integrationRegression.assessment.projection.eligible, false)

    const reverted = await assess(fixture.refs.reverted)

    assert.equal(reverted.source.snapshot.head, fixture.refs.reverted)
    assert.equal(reverted.assessment.result.source.head, fixture.refs.reverted)
    assert.equal(reverted.assessment.result.targetContract.status, 'failed')
    assert.equal(reverted.assessment.result.integration.status, 'failed')
    assert.equal(reverted.assessment.projection.eligible, false)
    const retainedReverted = structuredClone(reverted.assessment)

    const integrated = {
      source: targetSource,
      assessment: await service.waitTargetAssessment(
        service.startTargetAssessment(
          {
            requestId: randomUUID(),
            targetId: created.id,
            allocationRevision: 2,
            sourceAttemptId: targetSource.id
          },
          LOCAL_ACTOR
        )
      )
    }

    assert.equal(integrated.assessment.result.targetContract.status, 'passed')
    assert.equal(integrated.assessment.result.targetContract.status, 'passed')
    assert.ok(
      integrated.assessment.result.works.every(
        (work) =>
          work.status === 'passed' && work.prerequisites.status === 'passed'
      )
    )
    assert.equal(integrated.assessment.result.integration.status, 'passed')
    assert.equal(integrated.assessment.projection.eligible, true)
    assert.equal(
      integrated.assessment.result.source.head,
      integrated.source.snapshot.head
    )
    assert.equal(
      integrated.assessment.result.source.runtimeSourceDigest,
      integrated.source.snapshot.runtimeSource.digest
    )

    const retained = structuredClone(integrated.assessment)

    await service.close()
    service = undefined
    server = await startServer(fixture.repository, {
      url: 'http://127.0.0.1:0',
      serviceOptions: {
        directory: runs,

        runner: async () => {
          throw new Error('Restart must not rerun retained evidence')
        }
      }
    })
    service = server.service
    assert.deepEqual(
      service.getTargetAssessment(retained.id).result,
      retained.result
    )
    const restartedReverted = service.getTargetAssessment(retainedReverted.id)

    assert.deepEqual(restartedReverted.result, retainedReverted.result)
    assert.equal(restartedReverted.result.source.head, fixture.refs.reverted)
    assert.equal(restartedReverted.result.integration.status, 'failed')
    assert.equal(restartedReverted.projection.eligible, false)
    assert.deepEqual(
      service
        .targetAssessments()
        .find((assessment) => assessment.id === retainedReverted.id)?.result,
      retainedReverted.result
    )
    const api = await fetch(
      server.origin + '/api/target-assessments/' + retained.id
    ).then((response) => response.json())
    const cliOutput = []
    const shown = await runCli(
      ['--url', server.origin, 'target-assessment-show', retained.id],
      {
        repositoryRoot: fixture.repository,

        write: (value) => cliOutput.push(value)
      }
    )

    assert.equal(shown, 0)
    assert.deepEqual(JSON.parse(cliOutput.join('')), api)
    assert.deepEqual(api, service.getTargetAssessment(retained.id))
    const acceptanceRequest = {
      requestId: randomUUID(),
      targetId: created.id,
      assessmentId: retained.id,
      reason: 'Accept the complete same-source full-runtime evidence',
      retirement: [
        'accepted.factory',
        'accepted.collaboration',
        'accepted.ui-context'
      ]
    }

    fs.writeFileSync(
      path.join(fixture.repository, 'target-acceptance.json'),
      JSON.stringify(acceptanceRequest)
    )
    cliOutput.length = 0
    const acceptedCode = await runCli(
      ['--url', server.origin, 'target-accept', 'target-acceptance.json'],
      {
        repositoryRoot: fixture.repository,

        write: (value) => cliOutput.push(value)
      }
    )

    assert.equal(acceptedCode, 0)
    const acceptance = JSON.parse(cliOutput.join(''))

    assert.equal(acceptance.targetId, created.id)
    assert.equal(service.contract().digest, targetContract.digest)
    assert.equal(
      service.getTargetAssessment(retained.id).projection.current,
      false
    )
    const historicalRevert = service.getTargetAssessment(retainedReverted.id)

    assert.deepEqual(historicalRevert.result, retainedReverted.result)
    assert.equal(historicalRevert.projection.current, false)
    assert.equal(historicalRevert.projection.eligible, false)
  } finally {
    if (server) {
      await server.close()
    } else {
      await service?.close()
    }

    fixture.cleanup()
  }
}

async function admittedDependentTaskFixture() {
  const f = await assessmentFixture(false, {}, true)
  let service = f.service
  const assessment = await service.waitTargetAssessment(
    service.startTargetAssessment(f.request, LOCAL_ACTOR)
  )
  const target = service.getTarget(f.request.targetId)
  const work = f.targetRequest.works[1]
  const taskId = randomUUID()
  const admissionId = randomUUID()

  service.decideTarget(
    {
      action: 'admit',
      targetId: target.id,
      expectedRevision: target.revision,
      requestId: admissionId,
      reason: 'Consume retained offline prerequisite evidence',
      workId: work.id,
      taskId,
      assessmentId: assessment.id
    },
    LOCAL_ACTOR
  )
  await service.close()
  service = createService(f.repository, { directory: f.runs })

  return {
    ...f,
    service,
    assessment,
    target,
    work,
    taskId,
    taskRequest: {
      requestId: taskId,
      stepId: work.stepId,
      objective: work.scope,
      allowedFiles: work.allowedFiles,
      workBinding: {
        targetId: target.id,
        workId: work.id,
        admissionId
      },
      adapter: 'demonstration',
      scenario: 'repair',
      contractDigest: service.contract().digest,
      revision: service.state().mapping.revision,
      budgets: { elapsedMs: 60000, toolCalls: 20, attempts: 3 }
    }
  }
}

function captureDerivedSource(...args) {
  const snapshot = sourceOwner.captureSource(...args)
  const generated = sourceOwner.createDerivedExecution({
    sourceRoot: snapshot.sourceRoot,
    verificationSource: snapshot.verificationSource,
    runtimeAuthority: snapshot.runtimeAuthority
  })

  for (const file of generated.files) {
    const destination = path.join(snapshot.sourceRoot, file.path)

    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.writeFileSync(destination, file.content, { flag: 'wx', mode: 0o444 })
  }

  const files = [...snapshot.files, ...generated.executionSource.files].sort(
    (a, b) => a.path.localeCompare(b.path)
  )
  const bytes = JSON.stringify(files)

  fs.rmSync(path.join(root, snapshot.manifestPath))
  fs.writeFileSync(path.join(root, snapshot.manifestPath), bytes, {
    flag: 'wx',
    mode: 0o444
  })

  return {
    ...snapshot,
    files,
    fileCount: files.length,
    digest: require('node:crypto')
      .createHash('sha256')
      .update(bytes)
      .digest('hex'),
    executionSource: generated.executionSource,
    configurationDigest: generated.executionSource.digest
  }
}

async function runDerivedSource(options) {
  const { containedProcess } = require('../agent-verifier.cjs')

  return require('../runner.cjs').runVerification({
    ...options,
    contract: {
      ...options.contract,
      configFile: options.snapshot.executionSource.roles.configuration
    },

    processRunner: (input) =>
      containedProcess(
        {
          ...input,
          cwd: options.snapshot.sourceRoot,
          args: [
            path.join(
              options.snapshot.sourceRoot,
              options.snapshot.executionSource.roles.bootstrap
            ),
            String(process.pid),
            ...input.args.slice(3),
            '--configLoader',
            'native'
          ]
        },
        {
          repositoryRoot: root,
          readRoots: [options.snapshot.sourceRoot],
          writeRoot: options.runDirectory
        }
      )
  })
}

async function candidateTargetFixture(distinct = 'failure', agentOptions = {}) {
  const f = await assessmentFixture(distinct, agentOptions)
  // The captured repository needs an installed dependency root for OS containment;
  // ordinary Vitest created only its local cache while resolving ancestor packages.
  const dependencies = path.join(f.repository, 'node_modules')

  fs.rmSync(dependencies, { recursive: true, force: true })
  fs.symlinkSync(path.join(root, 'node_modules'), dependencies, 'dir')
  const task = await f.service.waitTask(
    f.service.startTask(
      {
        requestId: randomUUID(),
        stepId: 'finalize-transaction-state',
        objective:
          'Produce an exact candidate runtime for independent frozen verifiers',
        allowedFiles: ['packages/factory/src/data-transact.ts'],
        adapter: 'demonstration',
        scenario: 'repair',
        contractDigest: f.service.contract().digest,
        revision: f.service.state().mapping.revision,
        budgets: { elapsedMs: 60000, toolCalls: 20, attempts: 3 }
      },
      LOCAL_ACTOR
    )
  )

  return {
    ...f,
    task,
    proofRequest: {
      ...f.request,
      sourceTaskId: task.id,
      sourceAttemptId: task.attempts.at(-1).id,
      role: 'target'
    }
  }
}

async function scopedWorkFixture(
  failure = null,
  deliveryAdapter = {},
  dependent = false
) {
  const f = referenceFixture()
  const service = createService(f.repository, {
    directory: f.runs,
    deliveryAdapter,
    agentOptions: {
      adapterFactory(task) {
        let turn = 0

        return {
          async next(observation) {
            if (++turn === 1) {
              return { tool: 'read', path: task.allowedFiles[0] }
            }

            if (turn > 2) {
              return { tool: 'finish' }
            }

            return {
              tool: 'replace',
              path: task.allowedFiles[0],
              digest: observation.digest,
              before: observation.content,
              after:
                failure === 'preservation'
                  ? observation.content.replace(
                      f.contract.definition.scenarios.find(
                        (item) => item.id === 'inverse-regression'
                      ).mutation.from,
                      f.contract.definition.scenarios.find(
                        (item) => item.id === 'inverse-regression'
                      ).mutation.to
                    )
                  : observation.content.replaceAll(
                      'DataTransact',
                      'CandidateTransaction'
                    )
            }
          }
        }
      }
    }
  })
  const accepted = await service.wait(
    service.start({ mode: 'candidate' }, LOCAL_ACTOR)
  )
  const first = service.prepareEvolution(
    { attemptId: accepted.id },
    LOCAL_ACTOR
  )

  service.decideEvolution(
    {
      id: first.id,
      decision: 'accept',
      reason: 'Preserve original runtime behavior'
    },
    LOCAL_ACTOR
  )
  const file = path.join(f.repository, f.contract.testFile)
  const bytes = fs.readFileSync(file, 'utf8')

  fs.chmodSync(file, 0o600)
  fs.writeFileSync(
    file,
    failure === 'shared'
      ? bytes
      : "import DataTransact from '../data-transact.js'\n" +
          bytes.replace(
            'expect(deferred.history).toBe(1)',
            "expect(deferred.history).toBe(1)\n      expect(DataTransact.name).toBe('DataTransact')"
          )
  )
  const baseline = await service.wait(
    service.start({ mode: 'candidate' }, LOCAL_ACTOR)
  )

  assert.equal(baseline.evidence.status, 'passed', baseline.error)
  const review = service.prepareEvolution(
    { attemptId: baseline.id },
    LOCAL_ACTOR
  )
  const request = pinnedTargetRequest(
    service,
    failure === null ? first : review
  )
  const obligation = review.candidate.contract.cases.find(
    (item) =>
      item.id === (failure === 'own' ? 'deferred.outcome' : 'deferred.snapshot')
  )

  assert.ok(obligation)
  const work = {
    id: randomUUID(),
    title: 'Preserve starting state',
    stepId: obligation.stepId,
    obligationIds: [obligation.id],
    scope: 'Preserve the captured starting state',
    allowedFiles: ['packages/factory/src/data-transact.ts'],
    prerequisites: []
  }
  const dependentObligation = dependent
    ? review.candidate.contract.cases.find(
        (item) => item.id === 'deferred.outcome'
      )
    : null
  const dependentWork = dependent
    ? {
        id: randomUUID(),
        title: 'Consume assessed starting state',
        stepId: dependentObligation.stepId,
        obligationIds: [dependentObligation.id],
        scope: 'Consume the exact assessed starting state',
        allowedFiles: ['packages/factory/src/data-transact.ts'],
        prerequisites: [
          { workId: work.id, handoff: 'Use the assessed source task behavior' }
        ]
      }
    : null

  request.works = dependent ? [work, dependentWork] : [work]
  request.pending = request.pending.filter(
    (id) => id !== obligation.id && id !== dependentObligation?.id
  )
  const target = service.decideTarget(request, LOCAL_ACTOR)
  const sourceProof = await service.wait(service.start({}, LOCAL_ACTOR))
  const taskId = randomUUID(),
    admissionId = randomUUID()
  const admitted = service.decideTarget(
    {
      action: 'admit',
      targetId: target.id,
      expectedRevision: target.revision,
      requestId: admissionId,
      reason: 'Admit exact independent work',
      workId: work.id,
      taskId,
      sourceAttemptId: sourceProof.id
    },
    LOCAL_ACTOR
  )
  const dependencies = path.join(f.repository, 'node_modules')

  fs.rmSync(dependencies, { recursive: true, force: true })
  fs.symlinkSync(path.join(root, 'node_modules'), dependencies, 'dir')
  const task = await service.waitTask(
    service.startTask(
      {
        requestId: taskId,
        stepId: work.stepId,
        objective: work.scope,
        allowedFiles: work.allowedFiles,
        workBinding: { targetId: target.id, workId: work.id, admissionId },
        adapter: 'demonstration',
        scenario: 'repair',
        contractDigest: service.contract().digest,
        revision: service.state().mapping.revision,
        budgets: { elapsedMs: 60000, toolCalls: 20, attempts: 3 }
      },
      LOCAL_ACTOR
    )
  )

  assert.equal(
    task.attempts.at(-1).verdict.evidence.status,
    failure === 'shared' ? 'passed' : 'failed'
  )
  const assessmentRequest = {
    requestId: randomUUID(),
    targetId: target.id,
    allocationRevision: admitted.revision,
    sourceTaskId: task.id,
    sourceAttemptId: task.attempts.at(-1).id
  }
  const assessment = await service.waitTargetAssessment(
    service.startTargetAssessment(assessmentRequest, LOCAL_ACTOR)
  )

  assert.equal(
    assessment.result.targetContract.status,
    ['preservation', 'own'].includes(failure) ? 'failed' : 'passed'
  )
  assert.equal(
    assessment.result.works[0].status,
    failure === 'own' ? 'failed' : 'passed'
  )
  assert.equal(
    assessment.result.integration.status,
    ['preservation', 'own'].includes(failure) ? 'failed' : 'pending'
  )
  assert.equal(assessment.projection.eligible, false)

  return {
    ...f,
    service,
    task,
    work,
    dependentWork,
    assessment,
    assessmentRequest,
    targetRequest: request
  }
}

module.exports = {
  assert,
  fs,
  path,
  test,
  randomUUID,
  evidenceOwner,
  sourceOwner,
  createService,
  LOCAL_ACTOR,
  createFullRuntimeFixture,
  startServer,
  runCli,
  root,
  parent,
  directory,
  referenceFixture,
  pinnedTargetRequest,
  assessmentFixture,
  fullRuntimeServiceEvidence,
  admittedDependentTaskFixture,
  captureDerivedSource,
  runDerivedSource,
  candidateTargetFixture,
  scopedWorkFixture
}
