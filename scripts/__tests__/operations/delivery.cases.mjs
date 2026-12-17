import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { testFolder } from './worker-fixture.mjs'
import {
  requirePushTip,
  verifyDelivery,
  routingChange
} from '../../ci/delivery-policy.mjs'
import { proofStore } from '../../ci/acceptance/proofs.mjs'
import { digest } from '../../ci/planning/identity.mjs'

const branch = 'refs/heads/codex/proof'
const head = 'a'.repeat(40)
const target = 'b'.repeat(40)
const previous = 'c'.repeat(40)
const candidate = { head, branch, previous, target, clean: true }
const update = [branch, head, branch, previous].join(' ') + '\n'

test('a single matching update binds both tips and rejects an unfetched remote', () => {
  const check = (line) => requirePushTip(line, candidate)

  check(update)
  check(update.replace(branch, 'HEAD'))
  for (const bad of [
    update + update,
    '',
    update.replace(previous, head),
    update.replace(head, target),
    update.replaceAll(branch, 'refs/heads/other'),
    update.replace(branch + ' ' + previous, 'refs/heads/main ' + previous),
    update.replace(branch, 'refs/tags/test')
  ]) {
    assert.throws(() => check(bad))
  }

  assert.throws(() =>
    requirePushTip(update.replaceAll(branch, 'refs/heads/main'), {
      ...candidate,
      branch: 'refs/heads/main'
    })
  )
})

test('a hook reopens the original evidence and never starts checks or accepts changed results', async (t) => {
  const folder = testFolder(t)
  const store = proofStore(folder)
  const proof = { status: 'passed', events: ['sample'] }
  let calls = 0
  let browser = 'completed'
  let snapshot = candidate
  const options = {
    snapshot: () => snapshot,

    proof: () => store.read('routing', candidate),

    browser: async (id) => ({ id, browser }),

    store,
    run: '31000aad-9f71-4676-82bb-4573f198b970',

    review: async (report) => {
      calls++
      assert.deepEqual(report, proof)
    }
  }

  const push = () =>
    verifyDelivery({ ...options, hook: { updates: update, remote: 'origin' } })

  await assert.rejects(push)
  await assert.rejects(verifyDelivery(options))
  const finish = store.begin('routing', candidate)

  finish(proof)
  await verifyDelivery(options)
  await push()
  await push()
  assert.equal(calls, 3)
  for (const changed of [
    { branch: 'refs/heads/other' },
    { head: target },
    { target: head },
    { clean: false },
    { previous: target }
  ]) {
    snapshot = { ...candidate, ...changed }
    await assert.rejects(push)
  }

  snapshot = candidate
  await assert.rejects(
    verifyDelivery({ ...options, hook: { updates: update, remote: 'other' } })
  )
  browser = 'replaced'
  await assert.rejects(push)
  browser = 'completed'
  store.begin('routing', candidate)
  await assert.rejects(push)
  assert.throws(() => finish(proof))
})

test('the last started attempt owns its result even when an earlier process completes last', (t) => {
  const folder = testFolder(t)
  const store = proofStore(folder)
  const before = store.begin('routing', candidate)
  const now = store.begin('routing', candidate)

  assert.throws(() => before({ ok: true }))
  assert.throws(() => store.read('routing', candidate))
  const { id } = now({ observations: [1] })

  assert.throws(() => now({ observations: [2] }))
  assert.throws(() => store.read('routing', { ...candidate, target: head }))
  const file = path.join(folder, id + '.json')
  const record = JSON.parse(readFileSync(file, 'utf8'))

  record.data.observations = []
  writeFileSync(file, JSON.stringify(record))
  assert.throws(() => store.read('routing', candidate))
})

test('failed or moving candidates invalidate earlier delivery without publishing a new result', async (t) => {
  const store = proofStore(testFolder(t))
  let current = candidate
  const options = {
    store,

    snapshot: () => current,

    browser: async () => digest('evidence'),

    proof: () => null,

    review: () => undefined,

    run: '31000aad-9f71-4676-82bb-4573f198b970'
  }

  for (const change of [
    { head: target },
    { target: head },
    { branch: 'refs/heads/other' },
    { clean: false }
  ]) {
    current = candidate
    await verifyDelivery(options)
    await assert.rejects(
      verifyDelivery({
        ...options,

        review: async () => {
          current = { ...candidate, ...change }
        }
      })
    )
    assert.throws(() => store.read('delivery', candidate))
  }

  current = candidate
  await verifyDelivery(options)
  await assert.rejects(
    verifyDelivery({
      ...options,

      browser: () => {
        throw Error('missing')
      }
    })
  )
  assert.throws(() => store.read('delivery', candidate))
})

test('routing changes require local proofs while isolated product edits do not start acceptance', () => {
  for (const file of [
    '.github/workflows/main.yml',
    'scripts/git-hooks/pre-push',
    'scripts/ci/delivery.mjs',
    'scripts/ci/execution/node.mjs',
    'scripts/__tests__/operations/graph.cases.mjs',
    'scripts/workspace-catalog.mjs',
    'scripts/local-validation.mjs',
    'package.json'
  ]) {
    assert.equal(routingChange([file]), true, file)
  }

  assert.equal(
    routingChange([
      '.gitignore',
      'apps/asyra-design/src/index.tsx',
      'apps/asyra-sim/scripts/__tests__/supervise-tests-ci.test.mjs'
    ]),
    false
  )
})

test('protection review refuses missing, ambiguous, skipped, stale, wrong-producer and revoked attestations', async () => {
  const { reviewProtection } =
    await import('../../ci/acceptance/protection.mjs')
  const rules = {
    enforcement: 'active',
    bypass_actors: [],
    rules: [
      {
        type: 'required_status_checks',
        parameters: {
          strict_required_status_checks_policy: true,
          required_status_checks: [
            { context: 'validate', integration_id: 10 },
            { context: 'delivery-evidence', integration_id: 20 }
          ]
        }
      }
    ]
  }
  const identity = {
    head,
    base: target,
    tree: 'e'.repeat(40),
    run: 7,
    attempt: 2,
    request: 42,
    repo: 'example/test',
    policy: digest('rules')
  }
  const source = {
    name: 'validate',
    app: { id: 10 },
    head_sha: head,
    status: 'completed',
    conclusion: 'success',
    id: 31
  }
  const attestation = {
    ...source,
    name: 'delivery-evidence',
    app: { id: 20 },
    id: 44
  }
  const proof = { identity, validation: 31, delivery: 44 }
  const checks = [source, attestation]
  const options = {
    rules,
    checks,
    identity,
    sourceApp: 10,
    deliveryApp: 20,
    proof,

    authenticated: (r) => r === proof
  }

  assert.doesNotThrow(() => reviewProtection(options))
  for (const changes of [
    { deliveryApp: null },
    { deliveryApp: 10 },
    { checks: [] },
    { checks: [source] },
    { checks: [attestation] },
    { checks: [...checks, source] },
    { checks: [...checks, attestation] },
    { authenticated: () => false },
    { proof: { ...proof } },
    { rules: { ...rules, bypass_actors: [{ actor_id: 7 }] } },
    { rules: { ...rules, enforcement: 'disabled' } }
  ]) {
    assert.throws(() => reviewProtection({ ...options, ...changes }))
  }

  for (const i of [0, 1]) {
    for (const delta of [
      { status: 'queued' },
      { head_sha: previous },
      { app: { id: 8 } },
      { id: 32 },
      ...['failure', 'neutral', 'skipped', 'cancelled', null].map(
        (conclusion) => ({ conclusion })
      )
    ]) {
      const edited = checks.with(i, { ...checks[i], ...delta })

      assert.throws(() => reviewProtection({ ...options, checks: edited }))
    }
  }

  for (const delta of [
    { base: previous },
    { head: previous },
    { tree: previous },
    { run: 1 },
    { attempt: 1 },
    { policy: digest(3) },
    { request: 43 },
    { repo: 'other/name' }
  ]) {
    assert.throws(() =>
      reviewProtection({ ...options, identity: { ...identity, ...delta } })
    )
  }

  const weak = structuredClone(rules)

  weak.rules[0].parameters.strict_required_status_checks_policy = false
  assert.throws(() => reviewProtection({ ...options, rules: weak }))
})
