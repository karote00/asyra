import {
  inventory,
  mainInputs,
  originalsForMain
} from '../../ci/hosted/main-materials.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { identity, ref } from './plan-examples.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import {
  pendingCommits,
  pendingApps,
  selectIntegrations,
  matchingSource,
  checkpoint
} from '../../ci/main-integration.mjs'

const [base, a, b, c, d] = ['base', 'a', 'b', 'c', 'd'].map(ref)
const lineage = [d, c, b, a, base]
const source = {
  ...identity(7),
  base,
  integration: ref('integration'),
  tree: ref('tree-b')
}
const pull = {
  merged_at: 'now',
  base: { repo: { full_name: source.repo }, ref: 'main' },
  head: { repo: { full_name: source.repo }, sha: source.head },
  merge_commit_sha: b,
  number: source.request
}
const run = {
  repository: { full_name: source.repo },
  head_repository: { full_name: source.repo },
  head_sha: source.head,
  event: 'pull_request',
  path: '.github/workflows/main.yml',
  pull_requests: [{ number: source.request }],
  id: 7,
  run_attempt: 1,
  status: 'completed',
  conclusion: 'success'
}
const id = 'build:apps/asyra-sim'
const key = digest(id)
const report = { id, key, status: 'passed' }
const plan = {
  identity: source,
  required: [id],
  prepare: [],
  operations: { [id]: { key } }
}
const doc = {
  version: 1,
  stamp: digest(plan),
  reports: [report],
  materials: [],
  selection: digest([[id, key]]),
  record: {
    identity: source,
    outcomes: [
      { id, key, status: 'passed', original: true, digest: digest(report) }
    ],
    conclusion: 'success'
  }
}
const claim = {
  commit: b,
  tree: source.tree,
  repo: source.repo,
  policy: source.policy,
  platform: source.platform,
  producer: source.producer
}

test('main reuse binds the exact push, checkout and policy and declines missing or superseded material', () => {
  const producer = {
    ...run,
    event: 'push',
    head_branch: 'main',
    path: '.github/workflows/main-integration.yml',
    head_sha: b
  }
  const jobs = ['scope', 'post-merge-integration', 'checkpoint'].map(
    (name, i) => ({
      id: i + 1,
      name,
      run_id: 7,
      run_attempt: 1,
      conclusion: 'success'
    })
  )
  const tool = {
    kind: 'tools',
    key: digest('tool'),
    project: { dependencies: { tool: '1' } }
  }
  const item = {
    kind: 'installation',
    key: tool.key,
    identity: digest(tool),
    repo: source.repo
  }
  const info = { ...source, integration: b }
  const index = inventory(
    info,
    source.tree,
    [item],
    [item, { ...item, key: digest('old'), age: 31 }]
  )

  assert.equal(index.rows.length, 1)
  const remote = {
    api: (route) =>
      route.includes('/jobs')
        ? { jobs, total_count: jobs.length }
        : { workflow_runs: [producer] },

    json: () => index
  }
  const next = {
    identity: { ...source, base: b, request: 55 },
    prepare: [],
    resources: [tool]
  }

  const check = (changes = {}, patch = {}, refs = {}, history = {}) =>
    mainInputs(
      { ...remote, ...patch },
      { ...next, identity: { ...next.identity, ...changes } },
      refs,
      { complete: true, records: [], ...history },
      () => source.tree
    )

  assert.deepEqual(check(), { [tool.key]: index.rows[0] })
  for (const delta of [
    { attempt: 2 },
    { fork: true },
    { base: a },
    { platform: 'different' },
    { policy: 'different' },
    { repo: 'other/project' }
  ]) {
    assert.deepEqual(check(delta), {})
  }

  assert.deepEqual(
    check(
      {},
      {
        json: () => {
          throw new Error('expired')
        }
      }
    ),
    {}
  )
  assert.deepEqual(
    check(
      {},
      {
        api: () => ({ workflow_runs: [{ ...producer, conclusion: 'failure' }] })
      }
    ),
    {}
  )
  assert.deepEqual(check({}, {}, { [tool.key]: item }), {})
  assert.deepEqual(check({}, {}, {}, { barrier: true }), {})
  assert.deepEqual(
    mainInputs(remote, next, {}, { complete: true, records: [] }, () =>
      ref('wrong')
    ),
    {}
  )
  assert.deepEqual(
    mainInputs(
      remote,
      { ...next, resources: [{ ...tool, project: {} }] },
      {},
      { complete: true, records: [] },
      () => source.tree
    ),
    {}
  )
})

const verified = () => matchingSource(claim, pull, [run], () => ({ doc, plan }))

test('only completed first-parent checkpoints can cover replaced pushes and older reruns', () => {
  assert.deepEqual(
    pendingCommits(c, [base], () => lineage.join('\n')),
    [a, b, c]
  )
  assert.deepEqual(
    pendingCommits(b, [d], () => lineage.join('\n')),
    []
  )
  assert.throws(() => pendingCommits(d, [], () => lineage.join('\n')))
  assert.throws(() =>
    pendingCommits(d, [ref('missing')], () => lineage.join('\n'))
  )
  assert.throws(() =>
    pendingCommits(ref('outside'), [base], () => lineage.join('\n'))
  )
  const success = {
    ...run,
    event: 'push',
    head_branch: 'main',
    path: '.github/workflows/main-integration.yml'
  }
  const jobs = [
    'scope',
    'post-merge-integration / production-artifact-tests',
    'checkpoint'
  ].map((name) => ({ name, run_id: 7, run_attempt: 1, conclusion: 'success' }))

  assert.equal(checkpoint(success, jobs, source.repo), true)
  for (const delta of [
    { run_attempt: 2 },
    { conclusion: 'failure' },
    { event: 'pull_request' },
    { head_branch: 'other' }
  ]) {
    assert.equal(checkpoint({ ...success, ...delta }, jobs, source.repo), false)
  }

  assert.equal(checkpoint(success, jobs.slice(0, 1), source.repo), false)
  assert.equal(
    checkpoint(
      success,
      jobs.map((job) =>
        job.name.startsWith('post-') ? { ...job, conclusion: 'failure' } : job
      ),
      source.repo
    ),
    false
  )
})

test('only a current, successful, complete source plan on the exact merged tree can supply consumer identities', () => {
  assert.deepEqual(verified(), { base, apps: ['asyra-sim'] })

  const read = () => ({ doc, plan })

  for (const change of [
    { tree: ref('wrong') },
    { commit: c },
    { policy: 'other' },
    { repo: 'other/project' }
  ]) {
    assert.equal(
      matchingSource({ ...claim, ...change }, pull, [run], read),
      null
    )
  }

  for (const delta of [
    { status: 'queued' },
    { conclusion: 'failure' },
    { conclusion: 'cancelled' },
    { run_attempt: 2 },
    { repository: { full_name: 'other/project' } }
  ]) {
    assert.equal(
      matchingSource(claim, pull, [run, { ...run, ...delta, id: 8 }], read),
      null
    )
  }

  for (const bad of [
    null,
    { doc: { ...doc, version: 0 }, plan },
    { doc, plan: { ...plan, required: [] } },
    { doc: { ...doc, record: { ...doc.record, outcomes: [] } }, plan }
  ]) {
    assert.equal(
      matchingSource(claim, pull, [run], () => bad),
      null
    )
  }
})

test('merge, squash and multi-commit rebase consume each verified span once and isolate intervening unverified changes', async () => {
  const recovered = []

  const recover = (from, to) => {
    recovered.push([from, to])

    return ['asyra-design']
  }

  for (const span of [[b], [a, b]]) {
    const items = await selectIntegrations(
      base,
      span,
      () => verified(),
      recover
    )

    assert.deepEqual(pendingApps(items), ['asyra-sim'])
    assert.equal(items.length, 1)
  }

  assert.deepEqual(recovered, [])
  const changes = await selectIntegrations(
    base,
    [a, b, c, d],
    (commit) => {
      if (commit === b) {
        return verified()
      }

      return commit === d ? { base: c, apps: ['asyra-sim'] } : null
    },
    recover
  )

  assert.deepEqual(recovered, [[b, c]])
  assert.deepEqual(pendingApps(changes), ['asyra-sim', 'asyra-design'])
  assert.throws(() => pendingApps([{ apps: ['unknown'] }]))
  await assert.rejects(() =>
    selectIntegrations(
      base,
      [a],
      () => null,
      () => {
        throw new Error('missing graph')
      }
    )
  )
})

test('a verified tip shares syntax across requests without granting results or reading the checkpoint twice', async () => {
  const { mainSource, syntaxPointer } =
    await import('../../ci/hosted/main-materials.mjs')
  const { syntaxIndex } = await import('../../ci/planning/syntax-index.mjs')
  const { fileLinks } = await import('../../ci/operations/syntax.mjs')
  const { tree } = await import('./plan-examples.mjs')
  const file = 'src/input.ts'
  const snapshot = tree({ [file]: 'export const x=1' })
  const initial = syntaxIndex({ identity: source })

  const parse = () => fileLinks(file, snapshot.read(file))

  const expected = initial.forTree(snapshot).syntax(file, parse)
  const saved = initial.save()
  const parser = digest('parser')
  const pointer = syntaxPointer(plan, {
    ...doc,
    index: saved.digest,
    parser: { key: parser }
  })
  const next = { ...source, run: 9, base: b, request: 99 }
  const push = {
    ...run,
    id: 8,
    event: 'push',
    head_branch: 'main',
    path: '.github/workflows/main-integration.yml',
    head_sha: b
  }
  const jobs = ['scope', 'post-merge-integration', 'checkpoint'].map(
    (name, i) => ({
      id: i + 1,
      name,
      run_id: 8,
      run_attempt: 1,
      conclusion: 'success'
    })
  )
  const index = inventory(
    { ...source, run: 8, integration: b },
    source.tree,
    [],
    [],
    pointer
  )
  let reads = 0
  const batches = []
  const remote = {
    entry: () => ({
      id: 41,
      size_in_bytes: 10,
      digest: 'sha256:' + digest('zip')
    }),

    prime(routes) {
      batches.push(routes)
    },

    api(route) {
      if (route.includes('/jobs')) {
        return { jobs, total_count: 3 }
      }

      if (route.endsWith('/7')) {
        return run
      }

      return { workflow_runs: [push] }
    },

    json(origin, name, member) {
      if (member === 'materials.gz') {
        reads++

        return index
      }

      assert.equal(origin.id, 7)
      assert.equal(name, 'source-index-1')
      assert.equal(member, 'syntax.gz')

      return saved
    }
  }

  const open = (
    patch = {},
    host = remote,
    history = { complete: true, records: [] }
  ) => mainSource(host, { ...next, ...patch }, history, () => source.tree)

  const pool = open()

  await pool.prepare()
  await pool.prepareSyntax(parser)
  assert.deepEqual(batches, [
    [
      'actions/runs/8/attempts/1/jobs?per_page=100&page=1',
      'actions/runs/8/artifacts?per_page=100&page=1'
    ],
    ['actions/runs/7', 'actions/runs/7/artifacts?per_page=100&page=1']
  ])
  const priorIndex = pool.syntax(parser)

  assert.ok(priorIndex)
  const { verifyPlannerOrigins } =
    await import('../../ci/hosted/planner-inputs.mjs')

  const verify = (claim) =>
    verifyPlannerOrigins(
      next,
      { index: claim },
      { action: 'install', key: parser },
      { history: { complete: true } },
      { reopen: async () => ({ run, entry: remote.entry }) },
      pool
    )

  await verify(priorIndex.origin)
  await assert.rejects(() => verify({ ...priorIndex.origin, checkpoint: {} }))
  const fresh = syntaxIndex({ identity: next, priorIndex })

  assert.deepEqual(
    fresh.forTree(snapshot).syntax(file, () => assert.fail('reparsed')),
    expected
  )
  assert.deepEqual(pool.rows(), [])
  assert.equal(reads, 1)
  let edits = 0

  fresh.forTree(tree({ [file]: 'new' })).syntax(file, () => {
    edits++

    return parse()
  })
  assert.equal(edits, 1)
  assert.equal(open().syntax(digest('changed')), undefined)
  for (const patch of [
    { fork: true },
    { attempt: 2 },
    { policy: 'other' },
    { platform: 'other' },
    { base: c }
  ]) {
    assert.equal(open(patch).syntax(parser), undefined)
  }

  assert.equal(
    open({}, remote, { complete: true, barrier: true }).syntax(parser),
    undefined
  )
  for (const patch of [
    { conclusion: 'failure' },
    { run_attempt: 2 },
    { head_sha: c }
  ]) {
    assert.equal(
      open(
        {},
        {
          ...remote,

          api: (r) => (r.endsWith('/7') ? { ...run, ...patch } : remote.api(r))
        }
      ).syntax(parser),
      undefined
    )
  }

  for (const broken of [
    () => ({ ...saved, content: {} }),
    () => {
      throw Error('expired')
    }
  ]) {
    assert.equal(
      open(
        {},
        {
          ...remote,

          json: (r, ...args) =>
            r.id === 7 ? broken() : remote.json(r, ...args)
        }
      ).syntax(parser),
      undefined
    )
  }

  assert.equal(
    inventory({ ...source, integration: c }, ref('another'), [], [], pointer)
      .syntax,
    undefined
  )
})

test('a final push with no fresh installs can still seed the exact validated tool origin', () => {
  const tool = { kind: 'installation', key: digest('locked project') }
  const original = {
    kind: 'installation',
    key: tool.key,
    identity: digest(tool),
    group: 'g0',
    checksum: digest('zip'),
    digest: digest('files'),
    members: 1,
    bytes: 7
  }
  const before = { ...source, run: 4, head: ref('earlier') }
  const earlier = {
    ...doc,
    materials: [original],
    record: { ...doc.record, identity: before }
  }
  const origin = {
    run: 4,
    attempt: 1,
    head: before.head,
    tree: before.tree,
    key: tool.key,
    material: digest(original)
  }
  const remote = {
    api: () => ({ ...run, id: 4, head_sha: before.head }),

    receipt: () => earlier,

    entry: () => ({})
  }
  const rows = originalsForMain(
    { ...plan, resources: [tool] },
    { ...doc, origins: [origin] },
    remote
  )

  assert.equal(rows.length, 1)
  assert.equal(rows[0].run, 4)
  assert.equal(rows[0].key, tool.key)
  assert.equal(rows[0].checksum, original.checksum)
})
