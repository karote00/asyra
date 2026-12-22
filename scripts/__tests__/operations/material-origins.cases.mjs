import assert from 'node:assert/strict'
import test from 'node:test'
import { identity, ref } from './plan-examples.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { resources } from '../../ci/hosted/materials.mjs'
import { selectMain } from '../../ci/hosted/main-materials.mjs'
import {
  restoredOrigins,
  inheritedMaterials
} from '../../ci/hosted/material-origins.mjs'

function example() {
  const before = { ...identity(4), integration: ref('merge4') }
  const target = { ...identity(7), integration: ref('merge7') }
  const tool = {
    kind: 'installation',
    key: digest('tool'),
    project: { dependencies: { ts: '1' } }
  }
  const id = 'build:packages/example'
  const key = digest(id)
  const output = { digest: digest('files'), members: 2, bytes: 33 }
  const report = {
    id,
    key,
    status: 'passed',
    observed: { output, tools: [tool.key] }
  }
  const proof = {
    run: 4,
    attempt: 1,
    tree: before.tree,
    head: before.head,
    digest: digest(report)
  }
  const run = {
    id: 4,
    run_attempt: 1,
    head_sha: before.head,
    repository: { full_name: before.repo },
    head_repository: { full_name: before.repo },
    event: 'pull_request',
    path: '.github/workflows/main.yml',
    status: 'completed',
    conclusion: 'success',
    pull_requests: [{ number: before.request }]
  }
  const outcomes = [
    { id, key, original: true, status: 'passed', digest: proof.digest }
  ]
  const doc = {
    version: 1,
    selection: digest([[id, key]]),
    stamp: digest('plan'),
    reports: [report],
    materials: [
      {
        kind: 'build',
        id,
        key,
        group: 'g0',
        checksum: digest('archive'),
        ...output
      },
      {
        kind: 'installation',
        key: tool.key,
        identity: digest(tool),
        group: 'g0',
        checksum: digest('tools'),
        ...output
      },
      {
        kind: 'installation',
        key: digest('unused'),
        identity: digest('unused'),
        group: 'g0',
        checksum: digest('other'),
        ...output
      }
    ],
    record: { identity: before, conclusion: 'success', outcomes }
  }
  const remote = {
    api: () => run,

    receipt: () => doc,

    entry: () => ({})
  }
  const documents = [{ run, doc }]
  const plan = {
    identity: target,
    resources: [tool, { kind: 'build', key }],
    operations: {
      [id]: { operation: { runner: 'build' }, status: 'restore', proof, key }
    },
    prepare: [id]
  }
  const refs = resources(documents, remote).select(plan)
  const groups = [
    {
      effects: [{ action: 'restore', key: tool.key, ...output }],
      restored: [{ id, key, ...output }]
    }
  ]
  const origins = restoredOrigins(groups, refs, documents, remote)

  return { run, doc, plan, groups, refs, documents, remote, origins, id, tool }
}

test('a merged retry retains only consumed original materials with one verified lookup per producer', () => {
  const { plan, remote, origins, id, tool } = example()
  let calls = 0
  const receipt = remote.receipt

  remote.receipt = () => {
    calls++

    return receipt()
  }

  const rows = inheritedMaterials(plan, origins, remote)

  assert.equal(calls, 1)
  assert.equal(rows.length, 2)
  assert.ok(
    rows.every(
      (r) => r.run === 4 && r.attempt === 1 && r.head === identity(4).head
    )
  )
  const next = {
    ...plan,
    identity: identity(10),
    operations: { [id]: { ...plan.operations[id], status: 'execute' } }
  }
  const selected = selectMain(next, rows, {}, { complete: true, records: [] })

  assert.equal(
    selected[plan.operations[id].key].proof,
    plan.operations[id].proof.digest
  )
  assert.equal(selected[tool.key].identity, digest(tool))
  assert.deepEqual(
    selectMain(next, rows, {}, { complete: true, records: [], barrier: true }),
    {}
  )
})

test('forged, missing, expired, failed or superseded producers do not supply material', () => {
  for (const change of [
    (x) => x.run.run_attempt++,
    (x) => {
      x.run.conclusion = 'failure'
    },
    (x) => {
      x.run.head_repository = { full_name: 'foreign/repo' }
    },
    (x) => x.doc.record.identity.request++,
    (x) => {
      x.doc.record.identity.policy = ref('changed')
    },
    (x) => {
      x.doc.record.identity.tree = ref('other tree')
    },
    (x) => {
      x.remote.entry = () => {
        throw new Error('expired')
      }
    },
    (x) => {
      x.remote.receipt = () => {
        throw new Error('unavailable')
      }
    },
    (x) => {
      x.plan.identity.fork = true
    }
  ]) {
    const fixture = example()

    change(fixture)
    assert.deepEqual(
      inheritedMaterials(fixture.plan, fixture.origins, fixture.remote),
      []
    )
  }

  for (const change of [
    (x) => {
      x.doc.materials[0].checksum = digest('replacement')
    },
    (x) => {
      x.plan.operations[x.id].proof.digest = digest('replacement')
    },
    (x) => {
      x.tool.project.dependencies.ts = '2'
    },
    (x) => {
      x.doc.materials.push(x.doc.materials[1])
    }
  ]) {
    const fixture = example()

    change(fixture)
    assert.ok(
      inheritedMaterials(fixture.plan, fixture.origins, fixture.remote).length <
        2
    )
  }
})

test('the collector checks current listings for every consumed same-request installation and build', () => {
  const { run, groups, refs, documents, remote, origins } = example()
  const names = []

  remote.entry = (source, name) => {
    assert.equal(source, run)
    names.push(name)

    return {}
  }

  assert.deepEqual(restoredOrigins(groups, refs, documents, remote), origins)
  assert.deepEqual(
    names.sort(),
    Object.values(refs)
      .map((r) => r.name)
      .sort()
  )
  for (const absent of names) {
    remote.entry = (_, name) => {
      if (name === absent) {
        throw Error('expired')
      }

      return {}
    }

    assert.throws(
      () => restoredOrigins(groups, refs, documents, remote),
      /expired/
    )
  }
})

test('main inputs never become same-request references and bad same-request restores fail validation', () => {
  const { groups, refs, documents, tool, remote } = example()

  assert.deepEqual(restoredOrigins(groups, {}, documents, remote), [])
  const original = refs[tool.key].checksum

  refs[tool.key].checksum = digest('substitution')
  assert.throws(() => restoredOrigins(groups, refs, documents, remote))
  refs[tool.key].checksum = original
  groups[0].effects[0].members++
  assert.throws(() => restoredOrigins(groups, refs, documents, remote))
  assert.throws(() => restoredOrigins(groups, refs, [], remote))
})

test('plan evidence bytes save a second transfer only after independent artifact authentication', async (t) => {
  const { proofTransfer, downloadVerifier, verifiedArtifact } =
    await import('../../ci/hosted/github.mjs')
  const { testFolder } = await import('./worker-fixture.mjs')
  const fs = await import('node:fs')
  const { checksum } = await import('../../ci/hosted/archives.mjs')
  const dir = testFolder(t)
  const name = 'source-main-1'
  const source = dir + '/original.zip'
  const dest = dir + '/verified.zip'

  fs.writeFileSync(source, 'proof')
  const run = {
    id: 17,
    head_sha: 'a',
    repository: { id: 1 },
    head_repository: { id: 1 }
  }
  const row = {
    id: 9,
    name,
    expired: false,
    workflow_run: {
      id: 17,
      head_sha: 'a',
      repository_id: 1,
      head_repository_id: 1
    },
    size_in_bytes: 5,
    digest: 'sha256:' + checksum(source)
  }
  const plan = proofTransfer()

  plan.offer(row, source)
  plan.offer({ ...row, id: 11, name: 'source-products-1-g0' }, source)
  plan.offer(
    { ...row, id: 12, name: 'source-evidence-1', size_in_bytes: 1024 * 1024 },
    source
  )
  const { planProofs } = await import('../../ci/hosted/request.mjs')
  const selected = { execute: [], reused: [] }
  const data = { refs: {}, planner: {}, shared: {} }
  const evidence = { ...row, id: 10, name: 'source-evidence-1' }
  const nonexistent = dir + '/never-open'
  const unused = proofTransfer()

  unused.offer(row, nonexistent)
  unused.offer(evidence, nonexistent)
  assert.deepEqual(planProofs(selected, data, unused), {})
  const checkpoint = { ...data, planner: { index: { checkpoint: {} } } }
  const delivery = planProofs(selected, checkpoint, plan)

  assert.deepEqual(Object.keys(delivery), ['9'])
  const delivered = JSON.parse(JSON.stringify(delivery))

  plan.offer(evidence, source)
  plan.offer(evidence, source)
  for (const [operations, inputs] of [
    [{ ...selected, reused: ['verified'] }, data],
    [
      {
        ...selected,
        execute: ['audit'],
        operations: { audit: { audit: { origins: [{}] } } }
      },
      data
    ],
    [selected, { ...data, planner: { parser: {} } }],
    [selected, { ...data, refs: { install: { kind: 'installation' } } }]
  ]) {
    assert.deepEqual(Object.keys(planProofs(operations, inputs, plan)), ['10'])
  }

  assert.deepEqual(Object.keys(planProofs(selected, checkpoint, plan)), [
    '9',
    '10'
  ])
  assert.deepEqual(
    Object.keys(planProofs(selected, { ...data, shared: { tool: {} } }, plan)),
    ['9', '10']
  )
  const verifier = proofTransfer()

  verifier.receive(delivered)
  let downloads = 0

  function fetch(current) {
    const asset = verifiedArtifact(run, [current], name)

    if (!verifier.restore(asset, dest)) {
      downloads++
    } else {
      downloadVerifier()(dest, asset)
    }
  }

  fetch(row)
  assert.equal(downloads, 0)
  assert.equal(fs.readFileSync(dest, 'utf8'), 'proof')
  fs.unlinkSync(dest)
  fetch({ ...row, id: 10 })
  assert.equal(downloads, 1)
  assert.throws(() => fetch({ ...row, expired: true }))
  assert.throws(() =>
    fetch({ ...row, digest: 'sha256:' + digest('different') })
  )
  fs.unlinkSync(dest)
  verifier.receive({ 9: Buffer.from('other').toString('base64') })
  assert.throws(() => fetch(row))
})

test('an entirely reused operation carries its original product and tools without importing unrelated assets', () => {
  const { plan, id, remote, tool, doc } = example()
  const op = plan.operations[id]

  plan.reused = [id]
  plan.resources = []
  op.status = 'reused'
  op.tools = [tool.key]

  const keys = () =>
    inheritedMaterials(plan, [], remote)
      .map((r) => r.key)
      .sort()

  assert.deepEqual(keys(), [op.key, tool.key].sort())
  op.tools = [digest('unused')]
  assert.ok(!keys().includes(digest('unused')))
  op.tools = [tool.key]
  op.proof.digest = digest('other proof')
  assert.deepEqual(keys(), [])
  op.proof.digest = doc.record.outcomes[0].digest
  doc.reports[0].observed.tools = []
  assert.deepEqual(keys(), [])
})
