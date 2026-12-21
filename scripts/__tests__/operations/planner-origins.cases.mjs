import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { identity } from './plan-examples.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { parserProject } from '../../ci/hosted/parser.mjs'
import * as inputs from '../../ci/hosted/planner-inputs.mjs'

test('planner-only hits require an independently reopened original even without a worker or tool hit', async () => {
  const target = identity(3)
  const producer = identity(1)
  const key = parserProject(
    JSON.parse(readFileSync('package.json')),
    readFileSync('yarn.lock', 'utf8')
  ).key
  const syntax = { content: { entries: [] } }

  syntax.digest = digest(syntax.content)
  const parser = {
    key,
    action: 'install',
    checksum: digest('parser'),
    tree: { digest: digest('contents') }
  }
  const doc = {
    parser,
    index: syntax.digest,
    record: { identity: producer, conclusion: 'success' }
  }
  const run = {
    id: 1,
    run_attempt: 1,
    head_sha: producer.head,
    repository: { full_name: target.repo },
    head_repository: { full_name: target.repo },
    status: 'completed',
    conclusion: 'success',
    event: 'pull_request',
    path: '.github/workflows/main.yml'
  }
  const prior = {
    history: { complete: true, barrier: false },
    documents: [{ doc, run }]
  }

  const asset = (name) => ({
    id: name.includes('parser') ? 10 : 11,
    digest: 'sha256:' + digest(name),
    size_in_bytes: 16,
    name
  })

  const remote = {
    entry: (_, name) => asset(name),

    stage: (assets) => assert.equal(assets.length, 2),

    file: (_run, _name, member) => assert.equal(member, 'parser.zip'),

    json: () => syntax
  }
  const planned = await inputs.plannerInputs(
    target,
    prior,
    remote,
    {},
    'unused',
    (_, fn) => fn()
  )
  const runtime = { ...planned.parser(), action: 'restore' }
  const origins = structuredClone(planned.origins)

  const { needsHistory } = await import('../../ci/hosted/request.mjs')
  const empty = { execute: [], reused: [] }
  const noTools = { shared: {}, refs: {} }

  for (const planner of [
    { parser: origins.parser },
    { index: origins.index },
    {}
  ]) {
    assert.equal(
      needsHistory(empty, { ...noTools, planner }),
      Boolean(Object.keys(planner).length)
    )
  }

  assert.equal(origins?.parser?.run, 1)
  assert.equal(origins.index.run, 1)
  let reads = 0
  const live = {
    reopen: async () => {
      reads++

      return { run, entry: asset }
    }
  }

  const verify = (
    source = prior,
    host = live,
    proof = origins,
    value = runtime
  ) => inputs.verifyPlannerOrigins(target, proof, value, source, host)

  await verify()
  assert.equal(reads, 1)
  await verify(prior, live, { parser: origins.parser })
  await assert.rejects(() => verify(prior, live, {}))
  for (const patch of [
    { run_attempt: 2 },
    { status: 'queued' },
    { pull_requests: [{ number: target.request + 1 }] },
    {
      pull_requests: [
        { number: target.request },
        { number: target.request + 1 }
      ]
    },
    { conclusion: 'failure' },
    { conclusion: 'cancelled' },
    { head_sha: target.head }
  ]) {
    await assert.rejects(() =>
      verify(prior, {
        reopen: async () => ({ run: { ...run, ...patch }, entry: asset })
      })
    )
  }

  await assert.rejects(() => verify({ ...prior, documents: [] }))
  await assert.rejects(() =>
    verify({ ...prior, history: { complete: true, barrier: true } })
  )
  await assert.rejects(() =>
    verify(prior, live, origins, { ...runtime, checksum: digest('changed') })
  )
  await assert.rejects(() =>
    verify(prior, {
      reopen: async () => ({
        run,

        entry: (name) => ({ ...asset(name), id: 32 })
      })
    })
  )
  await assert.rejects(() =>
    verify(prior, {
      reopen: async () => ({
        run,

        entry: () => {
          throw Error('expired')
        }
      })
    })
  )
  await assert.rejects(() =>
    verify(prior, live, {
      ...origins,
      parser: { ...origins.parser, tree: target.tree }
    })
  )
  await assert.rejects(() =>
    verify(prior, live, {
      ...origins,
      parser: { ...origins.parser, checkpoint: {} }
    })
  )
  doc.parser = { ...parser, action: 'restore' }
  await assert.rejects(() => verify())
})
