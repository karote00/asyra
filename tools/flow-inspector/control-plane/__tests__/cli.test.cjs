/* global fetch, URL, Response */
/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const { startServer } = require('../server.cjs')
const { main } = require('../cli.cjs')
const {
  createAcceptedRepository
} = require('./accepted-repository-fixture.cjs')
const root = path.resolve(__dirname, '../../../..')

test('local CLI selects a product manifest without retargeting a remote service', async (t) => {
  const { sha256 } = require('../snapshot.cjs')
  const parent = path.join(root, 'tmp/flow-inspector/cli-tests')

  fs.mkdirSync(parent, { recursive: true })
  const directory = fs.mkdtempSync(path.join(parent, 'selection-'))
  const manifestPath = path.relative(
    root,
    path.join(directory, 'flow-contracts.json')
  )
  const definition = structuredClone(
    require('../../../../packages/factory/flow-contracts.json')
  )

  definition.manifestPath = manifestPath
  fs.writeFileSync(path.join(root, manifestPath), JSON.stringify(definition))
  t.after(() => {
    fs.rmSync(directory, { recursive: true, force: true })
    fs.rmSync(
      path.join(root, 'tmp/flow-inspector/products', sha256(manifestPath)),
      { recursive: true, force: true }
    )
  })
  const output = []

  assert.equal(
    await main(['--manifest', manifestPath, 'status'], {
      repositoryRoot: root,

      write: (line) => output.push(line)
    }),
    0
  )
  assert.equal(JSON.parse(output.join('')).manifestPath, manifestPath)
  await assert.rejects(
    main(['--manifest', manifestPath, '--url', 'http://127.0.0.1:1', 'status']),
    /selection|manifest|Usage/
  )
})

test('offline provider contract uses identical CLI, HTTP and service task evidence', async () => {
  const { randomUUID } = require('node:crypto')
  const parent = path.join(root, 'tmp/flow-inspector/cli-tests')

  fs.mkdirSync(parent, { recursive: true })
  const directory = fs.mkdtempSync(path.join(parent, 'provider-'))
  const authorization = {
    id: randomUUID(),
    actor: 'local-developer',
    adapter: 'codex-app-server',
    model: 'gpt-5.6-sol',
    billing: 'chatgpt-subscription',
    maxRequests: 1,
    expiresAt: '2099-01-01T00:00:00.000Z'
  }
  const server = await startServer(root, {
    url: 'http://127.0.0.1:0',
    serviceOptions: {
      directory,
      agentOptions: {
        available: () => true,

        providerAuthorization: authorization,

        providerComplete: async () => ({
          terminal: true,
          text: '{"tool":"shell"}',
          usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 }
        })
      }
    }
  })
  const messages = []

  try {
    const state = server.service.state()
    const request = {
      requestId: randomUUID(),
      stepId: 'finalize-transaction-state',
      objective: 'Offline provider denial',
      adapter: 'provider',
      scenario: 'task',
      providerAuthorizationId: authorization.id,
      allowedFiles: ['packages/factory/src/data-transact.ts'],
      contractDigest: state.contract.digest,
      revision: 1,
      budgets: { elapsedMs: 60000, toolCalls: 3, attempts: 2 }
    }
    const file = path.join(directory, 'request.json')

    fs.writeFileSync(file, JSON.stringify(request))

    const invoke = (...args) =>
      main(['--url', server.origin, ...args], {
        repositoryRoot: root,

        write: (value) => messages.push(value)
      })

    await invoke('task-start', path.relative(root, file))
    await server.service.waitTask(request.requestId)
    messages.length = 0
    await invoke('task-show', request.requestId)
    const http = await fetch(
      server.origin + '/api/tasks/' + request.requestId
    ).then((response) => response.json())

    assert.deepEqual(JSON.parse(messages.join('')), http)
    assert.deepEqual(http, server.service.getTask(request.requestId))
    assert.equal(http.providerRequests[0].usage.totalTokens, 3)
    assert.equal(http.deliveryStatus, 'not-delivered')
  } finally {
    await server.close()
  }
})

test(
  'CLI attaches to the running board and uses its action and evidence authority',
  { timeout: Infinity },
  async () => {
    const parent = path.join(root, 'tmp/flow-inspector/cli-tests')

    fs.mkdirSync(parent, { recursive: true })
    const directory = fs.mkdtempSync(path.join(parent, 'store-'))
    const server = await startServer(root, {
      url: 'http://127.0.0.1:0',
      serviceOptions: { directory }
    })
    const messages = []
    const options = { write: (value) => messages.push(value) }

    const invoke = (...args) => main(['--url', server.origin, ...args], options)

    try {
      assert.equal(await invoke('mapping-diff'), 0)
      assert.match(messages.join('\n'), /unchanged/)
      assert.equal(await invoke('verify'), 0)
      const runs = server.service.state().runs

      assert.equal(runs.length, 1)
      assert.equal(runs[0].status, 'passed')
      assert.equal(await invoke('show', runs[0].id), 0)
      assert.equal(runs[0].scenario, 'baseline')
      assert.match(messages.join('\n'), /Mapping/)
      assert.equal(await invoke('status'), 0)
      await assert.rejects(invoke('mapping-accept', 'invalid', 'reason'))
      assert.equal(server.service.state().runs.length, runs.length)
    } finally {
      await server.close()
      fs.rmSync(directory, { recursive: true, force: true })
    }
  }
)

test(
  'Phase 4 CLI and HTTP share candidate review and read-only baseline snapshot',
  { timeout: Infinity },
  async (t) => {
    const parent = path.join(root, 'tmp/flow-inspector/cli-tests')

    fs.mkdirSync(parent, { recursive: true })
    const directory = fs.mkdtempSync(path.join(parent, 'phase4-'))

    t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
    const server = await startServer(root, {
      url: 'http://127.0.0.1:0',
      serviceOptions: { directory }
    })
    const messages = []

    const invoke = (...args) =>
      main(['--url', server.origin, ...args], {
        write: (value) => messages.push(value)
      })

    try {
      assert.equal(await invoke('candidate'), 0)
      const id = server.service.state().runs[0].id

      assert.equal(await invoke('contract-diff', id), 0)
      const review = server.service.state().evolution.reviews[0]

      assert.equal(
        await invoke('contract-accept', review.id, 'Reviewed candidate'),
        0
      )
      assert.equal(await invoke('shared'), 0)
      assert.match(messages.at(-1), /observedAt/)
      assert.match(messages.at(-1), /not-assessed/)
      assert.equal(server.service.state().evolution.revision, 2)
    } finally {
      await server.close()
    }
  }
)

test('CI trial uses captured candidate proof while protected CI retains its accepted-base blocker', async (t) => {
  const originalFetch = globalThis.fetch

  t.after(() => {
    globalThis.fetch = originalFetch
  })
  for (const status of ['passed', 'failed', 'unknown', undefined]) {
    const record = {
      id: 'trial-candidate',
      phase: 'completed',
      evidence:
        status === undefined
          ? undefined
          : { status, cases: [], flows: [], issues: [] },
      ci: {
        evidence: { status: 'unknown' },
        deliveryStatus: 'blocked',
        blockers: ['Candidate differs from accepted supported obligations']
      }
    }

    globalThis.fetch = async (input) => {
      const pathname = new URL(input).pathname

      if (pathname === '/api/session') {
        return Response.json({ capability: 'test' })
      }

      if (pathname === '/api/runs') {
        return Response.json({ id: record.id })
      }

      assert.equal(pathname, '/api/runs/' + record.id)

      return Response.json(record)
    }

    const messages = []
    const options = { write: (value) => messages.push(value) }

    assert.equal(
      await main(['--url', 'http://127.0.0.1:1', 'ci-trial'], options),
      status === 'passed' ? 0 : 1,
      String(status)
    )
    assert.match(messages.join('\n'), /blocked/)
    assert.equal(await main(['--url', 'http://127.0.0.1:1', 'ci'], options), 1)
  }
})

test(
  'CI trial reports behavioral results separately from mandatory delivery enforcement',
  { timeout: Infinity },
  async (t) => {
    const parent = path.join(root, 'tmp/flow-inspector/cli-tests')

    fs.mkdirSync(parent, { recursive: true })
    const directory = fs.mkdtempSync(path.join(parent, 'trial-'))

    t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
    const repository = createAcceptedRepository(root, directory)
    const server = await startServer(repository, {
      url: 'http://127.0.0.1:0',
      serviceOptions: { directory: path.join(repository, 'tmp/store') }
    })
    const messages = []

    try {
      assert.equal(
        await main(['--url', server.origin, 'ci-trial'], {
          write: (v) => messages.push(v)
        }),
        0,
        messages.join('\n')
      )
      assert.match(messages.join('\n'), /trial.*not.*required/i)
      assert.match(messages.join('\n'), /blocked/)
      assert.equal(server.service.state().runs.length, 1)
      assert.equal(
        await main(['--url', server.origin, 'ci-demo'], {
          write: (v) => messages.push(v)
        }),
        1
      )
      const negative = server.service.get(server.service.state().runs[0].id)

      assert.equal(negative.ci.evidence.status, 'failed')
      assert.equal(negative.ci.deliveryStatus, 'blocked')
      assert.deepEqual(
        negative.evidence.cases
          .filter((c) => c.status === 'failed')
          .map((c) => c.id)
          .sort(),
        server.service
          .contract()
          .definition.scenarios.find(
            (scenario) => scenario.id === 'inverse-regression'
          )
          .expectedFailedCaseIds.slice()
          .sort()
      )
      assert.equal(
        await main(['--url', server.origin, 'ci-trial'], {
          write: (v) => messages.push(v)
        }),
        0,
        messages.join('\n')
      )
      const recovery = server.service.get(server.service.state().runs[0].id)

      assert.equal(
        recovery.ci.evidence.passedCount,
        server.service.contract().cases.length
      )
      assert.equal(recovery.snapshot.digest, negative.snapshot.digest)
    } finally {
      await server.close()
    }
  }
)

test(
  'Phase 5 CLI and HTTP share task start, cancellation, handoff and retry identity',
  { timeout: Infinity },
  async (t) => {
    const { randomUUID } = require('node:crypto')
    const parent = path.join(root, 'tmp/flow-inspector/cli-tests')

    fs.mkdirSync(parent, { recursive: true })
    const directory = fs.mkdtempSync(path.join(parent, 'phase5-'))

    t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
    const server = await startServer(root, {
      url: 'http://127.0.0.1:0',
      serviceOptions: { directory, agentOptions: { available: () => true } }
    })
    const messages = []

    const invoke = (...args) =>
      main(['--url', server.origin, ...args], {
        repositoryRoot: root,

        write: (value) => messages.push(value)
      })

    try {
      const state = server.service.state()
      const request = {
        requestId: randomUUID(),
        stepId: 'finalize-transaction-state',
        objective: 'Review isolated source',
        allowedFiles: ['packages/factory/src/data-transact.ts'],
        adapter: 'demonstration',
        scenario: 'stall',
        contractDigest: state.contract.digest,
        revision: state.mapping.revision,
        budgets: { elapsedMs: 10000, toolCalls: 20, attempts: 3 }
      }
      const file = path.join(directory, 'request.json')

      fs.writeFileSync(file, JSON.stringify(request))
      const denied = await fetch(server.origin + '/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request)
      })

      assert.equal(denied.status, 403)
      assert.equal(await invoke('task-start', path.relative(root, file)), 0)
      const id = JSON.parse(messages.at(-1)).id

      assert.equal(id, request.requestId)
      assert.equal(await invoke('task-cancel', id), 0)
      assert.equal(await invoke('task-show', id), 0)
      assert.equal(JSON.parse(messages.at(-1)).phase, 'cancelled')
      assert.equal(await invoke('task-handoff', id), 0)
      assert.equal(await invoke('status'), 0)
      assert.equal(JSON.parse(messages.at(-1)).tasks.records[0].id, id)
      assert.equal(server.service.getTask(id).phase, 'handed-off')
      assert.equal(server.service.getTask(id).deliveryStatus, 'not-delivered')
    } finally {
      await server.close()
    }
  }
)

test('target decisions share API CLI audit and survive service restart without running candidates', async (t) => {
  const { randomUUID } = require('node:crypto')
  const parent = path.join(root, 'tmp/flow-inspector/cli-tests')

  fs.mkdirSync(parent, { recursive: true })
  const directory = fs.mkdtempSync(path.join(parent, 'targets-'))

  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  let server = await startServer(root, {
    url: 'http://127.0.0.1:0',
    serviceOptions: { directory }
  })

  try {
    const state = server.service.state()
    const request = {
      action: 'create',
      requestId: randomUUID(),
      expectedRevision: 0,
      reason: 'Offline target UI parity',
      flowId: 'deferred-publication',
      targetRevision: state.contract.digest,
      acceptedBaseline: {
        revision: state.mapping.revision,
        contractDigest: state.contract.digest
      },
      objective: 'Develop deferred behavior',
      works: [],
      pending: ['deferred.snapshot', 'deferred.outcome', 'deferred.delivery']
    }

    assert.equal(
      (
        await fetch(server.origin + '/api/targets/decide', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(request)
        })
      ).status,
      403
    )
    const file = path.join(directory, 'target-request.json')

    fs.writeFileSync(file, JSON.stringify(request))
    let messages = []

    const invoke = (...args) =>
      main(['--url', server.origin, ...args], {
        repositoryRoot: root,

        write: (value) => messages.push(value)
      })

    await invoke('target-decide', path.relative(root, file))
    assert.equal(JSON.parse(messages.join('')).revision, 1)
    messages = []
    await invoke('target-show', request.requestId)
    const api = await fetch(
      server.origin + '/api/targets/' + request.requestId
    ).then((r) => r.json())

    assert.deepEqual(JSON.parse(messages.join('')), api)
    assert.deepEqual(api, server.service.getTarget(request.requestId))
    assert.equal(api.status, 'pending')
    assert.equal(api.history.length, 1)
    assert.equal(server.service.state().tasks.records.length, 0)
    await server.close()
    server = await startServer(root, {
      url: 'http://127.0.0.1:0',
      serviceOptions: { directory }
    })
    assert.deepEqual(server.service.getTarget(request.requestId), api)
    messages = []
    await invoke('target-decide', path.relative(root, file))
    assert.equal(JSON.parse(messages.join('')).revision, 1)
    assert.equal(server.service.getTarget(request.requestId).history.length, 1)
    messages = []
    await invoke('targets')
    assert.equal(JSON.parse(messages.join('')).records.length, 1)
    const session = await fetch(server.origin + '/api/session').then((r) =>
      r.json()
    )
    const conflict = await fetch(server.origin + '/api/targets/decide', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-proof-capability': session.capability
      },
      body: JSON.stringify({ ...request, reason: 'conflict' })
    })

    assert.equal(conflict.status, 409)
  } finally {
    await server.close()
  }
})

test('API CLI work admission locks source before task launch, rejects bypass and survives restart', async (t) => {
  const { randomUUID } = require('node:crypto')
  const { LOCAL_ACTOR } = require('../service.cjs')
  const { captureSource } = require('../snapshot.cjs')
  const parent = path.join(root, 'tmp/flow-inspector/cli-tests')

  fs.mkdirSync(parent, { recursive: true })
  const directory = fs.mkdtempSync(path.join(parent, 'admission-'))
  let captures = 0,
    wrongSource = false
  const serviceOptions = {
    directory,
    agentOptions: {
      available: () => true,

      capture: (...args) => {
        captures++
        const snapshot = captureSource(...args)

        return wrongSource ? { ...snapshot, digest: '0'.repeat(64) } : snapshot
      },

      verify: async () => ({ evidence: { status: 'unknown' } })
    }
  }
  let server = await startServer(root, {
    url: 'http://127.0.0.1:0',
    serviceOptions
  })

  t.after(async () => {
    await server.close()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const contract = server.service.contract()
  const source = await server.service.wait(
    server.service.start({}, LOCAL_ACTOR)
  )

  assert.equal(source.evidence.status, 'passed')
  const work = {
    id: randomUUID(),
    title: 'Bounded outcome',
    scope: 'Preserve commit outcome',
    stepId: 'finalize-transaction-state',
    obligationIds: ['deferred.outcome'],
    allowedFiles: ['packages/factory/src/data-transact.ts'],
    prerequisites: []
  }
  const target = server.service.decideTarget(
    {
      action: 'create',
      requestId: randomUUID(),
      expectedRevision: 0,
      reason: 'Create independent work',
      flowId: 'deferred-publication',
      targetRevision: contract.digest,
      acceptedBaseline: { revision: 1, contractDigest: contract.digest },
      objective: 'Develop deferred behavior',
      works: [work],
      pending: ['deferred.snapshot', 'deferred.delivery']
    },
    LOCAL_ACTOR
  )
  const admission = {
    action: 'admit',
    targetId: target.id,
    requestId: randomUUID(),
    expectedRevision: 1,
    reason: 'Lock baseline before execution',
    workId: work.id,
    taskId: randomUUID(),
    sourceAttemptId: source.id
  }
  const file = path.join(directory, 'request.json')

  const invoke = async (...args) => {
    const output = []

    await main(['--url', server.origin, ...args], {
      repositoryRoot: root,

      write: (v) => output.push(v)
    })

    return JSON.parse(output.join(''))
  }

  fs.writeFileSync(file, JSON.stringify(admission))
  const saved = await invoke('target-decide', path.relative(root, file))

  assert.equal(saved.revision, 2)
  assert.equal(captures, 0)
  const request = {
    requestId: admission.taskId,
    stepId: work.stepId,
    objective: work.scope,
    allowedFiles: work.allowedFiles,
    adapter: 'demonstration',
    scenario: 'scope-violation',
    contractDigest: contract.digest,
    revision: 1,
    budgets: { elapsedMs: 60000, toolCalls: 20, attempts: 3 },
    workBinding: {
      targetId: target.id,
      workId: work.id,
      admissionId: admission.requestId
    }
  }
  const omitted = { ...request }

  delete omitted.workBinding
  assert.throws(
    () => server.service.startTask(omitted, LOCAL_ACTOR),
    /admission/i
  )
  assert.throws(
    () =>
      server.service.startTask({ ...request, objective: 'other' }, LOCAL_ACTOR),
    /scope/i
  )
  assert.equal(captures, 0)
  wrongSource = true
  assert.throws(() => server.service.startTask(request, LOCAL_ACTOR), /source/i)
  assert.equal(server.service.state().tasks.records.length, 0)
  wrongSource = false
  fs.writeFileSync(file, JSON.stringify(request))
  await invoke('task-start', path.relative(root, file))
  await server.service.waitTask(request.requestId)
  assert.equal(server.service.getTask(request.requestId).attempts.length, 1)
  const detail = await invoke('target-show', target.id)

  assert.equal(detail.tasks[0].task.id, request.requestId)
  assert.equal(detail.works[0].assessment.status, 'unknown')
  assert.equal(detail.status, 'pending')
  const api = await fetch(server.origin + '/api/targets/' + target.id).then(
    (r) => r.json()
  )

  assert.deepEqual(detail, api)
  await server.close()
  server = await startServer(root, {
    url: 'http://127.0.0.1:0',
    serviceOptions
  })
  assert.deepEqual(await invoke('target-show', target.id), detail)
  assert.equal(
    server.service.startTask(request, LOCAL_ACTOR),
    request.requestId
  )
  assert.equal(server.service.getTask(request.requestId).attempts.length, 1)
  await server.service.controlTask(
    request.requestId,
    { action: 'resume', scenario: 'scope-violation' },
    LOCAL_ACTOR
  )
  await server.service.waitTask(request.requestId)
  assert.equal(server.service.getTask(request.requestId).attempts.length, 2)
  assert.equal(server.service.state().mapping.revision, 1)
})

async function runAssessmentCliLifecycle() {
  const { randomUUID } = require('node:crypto')
  const { createService, LOCAL_ACTOR } = require('../service.cjs')
  const sourceOwner = require('../snapshot.cjs')
  const contract = require('../contracts.cjs').loadContract(root)
  const parent = path.join(root, 'tmp/flow-inspector/cli-assessment-tests')

  fs.mkdirSync(parent, { recursive: true })
  const directory = fs.mkdtempSync(path.join(parent, 'run-'))
  const snapshot = sourceOwner.captureSource(
    root,
    path.join(directory, 'initial'),
    contract
  )
  const repository = snapshot.sourceRoot
  let service = createService(repository),
    server

  const makeTarget = (review) => {
    const flow = review.candidate.contract.flows[0]
    const cases = review.candidate.contract.cases.filter(
      (item) => item.flowId === flow.id
    )
    const request = {
      action: 'create',
      requestId: randomUUID(),
      expectedRevision: 0,
      reason: 'CLI frozen target',
      flowId: flow.id,
      targetRevision: review.candidate.contract.digest,
      targetReviewId: review.id,
      acceptedBaseline: {
        revision: service.state().mapping.revision,
        contractDigest: service.contract().digest
      },
      objective: 'Prove complete CLI target',
      works: cases.map((item) => ({
        id: randomUUID(),
        title: item.id,
        stepId: item.stepId,
        obligationIds: [item.id],
        scope: 'Prove obligation',
        allowedFiles: ['packages/factory/src/data-transact.ts'],
        prerequisites: []
      })),
      pending: []
    }

    return { request, target: service.decideTarget(request, LOCAL_ACTOR) }
  }

  let holdCancellation = false
  let signalCancellationReady
  const cancellationReady = new Promise((resolve) => {
    signalCancellationReady = resolve
  })

  const invoke = async (args, remote = false) => {
    const messages = []
    const code = await main(remote ? ['--url', server.origin, ...args] : args, {
      repositoryRoot: repository,

      write: (value) => messages.push(value)
    })

    return { code, value: JSON.parse(messages.at(-1)) }
  }

  try {
    const proof = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )
    const review = service.prepareEvolution(
      { attemptId: proof.id },
      LOCAL_ACTOR
    )

    service.decideEvolution(
      {
        id: review.id,
        decision: 'accept',
        reason: 'Explicit CLI accepted source'
      },
      LOCAL_ACTOR
    )
    const { target, request: targetRequest } = makeTarget(review)
    const request = {
      requestId: randomUUID(),
      targetId: target.id,
      allocationRevision: 1,
      sourceAttemptId: proof.id
    }
    const input = path.join(repository, 'assessment.json')

    fs.writeFileSync(input, JSON.stringify(request))
    await service.close()
    const local = await invoke(['target-assess', 'assessment.json'])

    assert.equal(local.code, 0)
    assert.equal(local.value.phase, 'completed')
    assert.equal(local.value.projection.eligible, true)
    server = await startServer(repository, {
      url: 'http://127.0.0.1:0',
      serviceOptions: {
        runner: async (options) => {
          if (holdCancellation && !options.signal.aborted) {
            signalCancellationReady()
            await new Promise((resolve) =>
              options.signal.addEventListener('abort', resolve, { once: true })
            )
          }

          return require('../runner.cjs').runVerification(options)
        }
      }
    })
    service = server.service
    const replay = await invoke(['target-assess', 'assessment.json'], true)

    assert.deepEqual(replay, local)
    const remoteRequest = { ...request, requestId: randomUUID() }

    fs.writeFileSync(input, JSON.stringify(remoteRequest))
    const remote = await invoke(['target-assess', 'assessment.json'], true)

    assert.equal(remote.code, 0)
    assert.equal(remote.value.phase, 'completed')
    assert.equal(remote.value.result.targetContract.status, 'passed')
    assert.equal(
      (await invoke(['target-assessment-show', remote.value.id], true)).code,
      0
    )
    assert.equal((await invoke(['target-assessments'], true)).value.length, 2)
    await assert.rejects(
      () => invoke(['target-assess', 'assessment.json', '--no-wait'], true),
      /Usage/
    )
    await assert.rejects(() => invoke(['target-assess'], true), /Usage/)
    service.decideTarget(
      {
        action: 'revise',
        targetId: target.id,
        requestId: randomUUID(),
        expectedRevision: 1,
        reason: 'Explicit pending allocation',
        objective: targetRequest.objective,
        works: [],
        pending: targetRequest.works.flatMap((work) => work.obligationIds)
      },
      LOCAL_ACTOR
    )
    const stale = await invoke(['target-assessment-wait', local.value.id], true)

    assert.equal(stale.code, 1)
    assert.equal(stale.value.result.integration.status, 'passed')
    assert.equal(stale.value.projection.current, false)
    const pendingRequest = {
      ...request,
      requestId: randomUUID(),
      allocationRevision: 2
    }

    fs.writeFileSync(input, JSON.stringify(pendingRequest))
    const pending = await invoke(['target-assess', 'assessment.json'], true)

    assert.equal(pending.code, 1)
    assert.equal(pending.value.result.targetContract.status, 'passed')
    assert.equal(pending.value.result.integration.status, 'pending')
    const assertions = path.join(repository, contract.testFile)
    const bytes = fs.readFileSync(assertions, 'utf8')

    fs.chmodSync(assertions, 0o600)
    fs.writeFileSync(
      assertions,
      bytes.replace(
        'expect(deferred.history).toBe(1)',
        'expect(deferred.history).toBe(2)'
      )
    )
    const failedProof = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )

    assert.equal(failedProof.evidence.status, 'failed')
    const failedReview = service.prepareEvolution(
      { attemptId: failedProof.id },
      LOCAL_ACTOR
    )
    const failedTarget = makeTarget(failedReview).target

    fs.writeFileSync(
      input,
      JSON.stringify({
        ...request,
        requestId: randomUUID(),
        targetId: failedTarget.id,
        sourceAttemptId: failedProof.id
      })
    )
    const failed = await invoke(['target-assess', 'assessment.json'], true)

    assert.equal(failed.code, 1)
    assert.equal(failed.value.result.targetContract.status, 'failed')
    assert.equal(failed.value.result.integration.status, 'failed')
    holdCancellation = true
    const cancelId = service.startTargetAssessment(
      { ...pendingRequest, requestId: randomUUID() },
      LOCAL_ACTOR
    )

    await cancellationReady
    let cancelled

    try {
      cancelled = await invoke(['target-assessment-cancel', cancelId], true)
    } finally {
      holdCancellation = false
    }

    assert.equal(cancelled.code, 0)
    assert.equal(cancelled.value.phase, 'cancelled')
    if (process.platform === 'darwin') {
      const dependencies = path.join(repository, 'node_modules')

      fs.rmSync(dependencies, { recursive: true, force: true })
      fs.symlinkSync(path.join(root, 'node_modules'), dependencies, 'dir')
      const task = await service.waitTask(
        service.startTask(
          {
            requestId: randomUUID(),
            stepId: 'finalize-transaction-state',
            objective: 'Exercise exact CLI candidate source authority',
            allowedFiles: ['packages/factory/src/data-transact.ts'],
            adapter: 'demonstration',
            scenario: 'repair',
            contractDigest: service.contract().digest,
            revision: service.state().mapping.revision,
            budgets: { elapsedMs: 60000, toolCalls: 20, attempts: 3 }
          },
          LOCAL_ACTOR
        )
      )
      const taskRequest = {
        ...request,
        requestId: randomUUID(),
        targetId: failedTarget.id,
        sourceTaskId: task.id,
        sourceAttemptId: task.attempts.at(-1).id
      }

      fs.writeFileSync(input, JSON.stringify(taskRequest))
      await server.close()
      server = undefined
      const taskLocal = await invoke(['target-assess', 'assessment.json'])

      assert.equal(taskLocal.code, 1)
      assert.equal(taskLocal.value.phase, 'completed')
      assert.equal(taskLocal.value.runtime.taskId, task.id)
      assert.equal(
        taskLocal.value.runtime.attemptId,
        taskRequest.sourceAttemptId
      )
      assert.equal(
        taskLocal.value.runtime.runtimeAuthorityDigest,
        task.snapshot.runtimeAuthority.digest
      )
      assert.equal(
        taskLocal.value.runtime.contractScopeDigest,
        task.snapshot.runtimeAuthority.contractScopeDigest
      )
      assert.equal(taskLocal.value.result.targetContract.status, 'failed')
      assert.equal(taskLocal.value.result.integration.status, 'failed')
      server = await startServer(repository, { url: 'http://127.0.0.1:0' })
      service = server.service
      assert.deepEqual(
        await invoke(['target-assess', 'assessment.json'], true),
        taskLocal
      )
      const taskRemoteRequest = { ...taskRequest, requestId: randomUUID() }

      fs.writeFileSync(input, JSON.stringify(taskRemoteRequest))
      const taskRemote = await invoke(
        ['target-assess', 'assessment.json'],
        true
      )

      assert.equal(taskRemote.code, 1)
      assert.equal(taskRemote.value.phase, 'completed')
      assert.equal(taskRemote.value.result.targetContract.status, 'failed')
      assert.equal(taskRemote.value.result.integration.status, 'failed')
      assert.equal(taskRemote.value.runtime.taskId, task.id)
      for (const slot of taskRemote.value.slots) {
        assert.equal(service.get(slot.id).format, 3)
      }

      await service.controlTask(task.id, { action: 'revoke' }, LOCAL_ACTOR)
      const taskReplay = await invoke(
        ['target-assess', 'assessment.json'],
        true
      )

      assert.equal(taskReplay.code, 1)
      assert.deepEqual(taskReplay.value.result, taskRemote.value.result)
      assert.equal(taskReplay.value.projection.current, false)
      const taskShown = await invoke(
        ['target-assessment-show', taskRemote.value.id],
        true
      )

      assert.equal(taskShown.code, 0)
      assert.deepEqual(taskShown.value.result, taskRemote.value.result)
      fs.writeFileSync(
        input,
        JSON.stringify({ ...taskRemoteRequest, requestId: randomUUID() })
      )
      await assert.rejects(
        () => invoke(['target-assess', 'assessment.json'], true),
        /unavailable/
      )
      fs.writeFileSync(
        input,
        JSON.stringify({
          ...taskRequest,
          requestId: randomUUID(),
          sourceTaskId: null
        })
      )
      await assert.rejects(
        () => invoke(['target-assess', 'assessment.json'], true),
        /Invalid/
      )
    }

    fs.writeFileSync(assertions, bytes + '\n')
    const passingProof = await service.wait(
      service.start({ mode: 'candidate' }, LOCAL_ACTOR)
    )

    assert.equal(passingProof.evidence.status, 'passed')
    const passingReview = service.prepareEvolution(
      { attemptId: passingProof.id },
      LOCAL_ACTOR
    )
    const { target: acceptanceTarget } = makeTarget(passingReview)

    await assert.rejects(
      () =>
        invoke(
          ['contract-accept', passingReview.id, 'Cannot bypass target proof'],
          true
        ),
      /target assessment/i
    )
    const acceptanceAssessmentRequest = {
      requestId: randomUUID(),
      targetId: acceptanceTarget.id,
      allocationRevision: 1,
      sourceAttemptId: passingProof.id
    }

    fs.writeFileSync(input, JSON.stringify(acceptanceAssessmentRequest))
    const eligible = await invoke(['target-assess', 'assessment.json'], true)

    assert.equal(eligible.code, 0)
    assert.equal(eligible.value.projection.targetContract.status, 'passed')
    assert.equal(service.contract().digest, contract.digest)
    const acceptanceFile = path.join(repository, 'target-acceptance.json')
    const acceptanceRequest = {
      requestId: randomUUID(),
      targetId: acceptanceTarget.id,
      assessmentId: eligible.value.id,
      reason: 'Accept exact complete offline CLI target',
      retirement: []
    }

    fs.writeFileSync(acceptanceFile, JSON.stringify(acceptanceRequest))
    await server.close()
    server = undefined
    const localAcceptance = await invoke([
      'target-accept',
      'target-acceptance.json'
    ])

    assert.equal(localAcceptance.code, 0)
    assert.equal(localAcceptance.value.assessmentId, eligible.value.id)
    server = await startServer(repository, { url: 'http://127.0.0.1:0' })
    service = server.service
    const remoteReplay = await invoke(
      ['target-accept', 'target-acceptance.json'],
      true
    )

    assert.deepEqual(remoteReplay, localAcceptance)
    await assert.rejects(() => invoke(['target-accept'], true), /Usage/)
  } finally {
    if (server) {
      await server.close()
    } else {
      await service.close()
    }

    fs.rmSync(directory, { recursive: true, force: true })
  }
}

test(
  'assessment CLI waits for real local and remote production while preserving pending failed stale and control outcomes',
  { timeout: Infinity },
  runAssessmentCliLifecycle
)
