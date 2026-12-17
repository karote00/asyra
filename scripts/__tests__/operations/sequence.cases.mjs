import test from 'node:test'
import assert from 'node:assert/strict'
import {
  example,
  fixture,
  identity,
  ref,
  tree,
  operation
} from './plan-examples.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { digest } from '../../ci/planning/identity.mjs'

function receipt(plan, results = plan.execute) {
  return {
    identity: plan.identity,
    conclusion: 'success',
    outcomes: results.map((id) => ({
      id,
      key: plan.operations[id].key,
      status: 'passed',
      original: true,
      digest: digest([id, plan.identity])
    }))
  }
}

const history = (...records) => ({
  records,
  complete: true,

  authenticate: () => true
})

const first = {
  'app.ts': 'two',
  'bridge.ts': 'new',
  'sim.test.mjs': 'two',
  'design.test.mjs': 'two'
}
const a = planCandidate(example(first))
const proof = receipt(a)
const archived = {
  kind: 'build',
  key: a.operations.compile.key,
  proof: proof.outcomes.find((row) => row.id === 'compile').digest,
  digest: digest('bundle')
}
const warm = {
  identity: identity(2),
  history: history(proof),

  archive: () => archived,

  verifyArchive: () => true
}

test('broad to narrow to metadata to mixed to reverted keeps only unproven work', () => {
  const second = { ...first, 'sim.test.mjs': 'three' }
  const b = planCandidate(example(second, warm))

  assert.deepEqual(b.execute, ['sim'])
  assert.deepEqual(b.reused, [
    'delivery',
    'dependency',
    'design',
    'lint',
    'naming'
  ])
  assert.deepEqual(
    b.resources.map((r) => r.kind),
    ['checkout']
  )
  const previous = history(proof, receipt(b))
  const mixed = { ...second, '.gitignore': 'updated' }
  const c = planCandidate(
    example(mixed, { identity: identity(3), history: previous })
  )

  assert.deepEqual(c.required, b.required)
  assert.deepEqual(c.execute, [])
  assert.deepEqual(c.groups, [])
  assert.deepEqual(c.resources, [])
  const d = planCandidate(
    example(
      { ...mixed, 'bridge.ts': 'further', 'app.ts': 'three' },
      { identity: identity(4), history: previous }
    )
  )

  assert.deepEqual(d.execute, [
    'compile',
    'delivery',
    'dependency',
    'design',
    'lint',
    'naming'
  ])
  const e = planCandidate(
    example(
      { ...mixed, 'app.ts': 'three' },
      { identity: identity(5), history: history(proof, receipt(b), receipt(d)) }
    )
  )

  assert.deepEqual(e.execute, ['compile', 'delivery', 'design'])
  const reverted = planCandidate(
    example(
      { 'sim.test.mjs': 'three' },
      { identity: identity(6), history: previous }
    )
  )

  assert.deepEqual(reverted.required, ['sim'])
  assert.deepEqual(reverted.execute, [])
  const cold = planCandidate(example(mixed, { identity: identity(3) }))

  assert.deepEqual(cold.execute, a.execute)
})
test('lost proof and missing bytes are independent and rebuilding a required producer replaces reuse', () => {
  const edit = { ...first, 'design.test.mjs': 'three' }
  const intact = planCandidate(example(edit, warm))

  assert.deepEqual(intact.execute, ['design'])
  assert.equal(intact.operations.compile.status, 'restore')
  assert.ok(intact.reused.includes('compile'))
  assert.ok(intact.prepare.includes('compile'))
  assert.equal(
    intact.resources.filter((item) => item.kind === 'build').length,
    1
  )
  for (const archive of [
    undefined,
    { ...archived, proof: digest('other') },
    { ...archived, digest: 'truncated' }
  ]) {
    const miss = planCandidate(
      example(edit, {
        ...warm,

        archive: () => archive
      })
    )

    assert.deepEqual(miss.execute, ['compile', 'design'])
    assert.equal(miss.operations.compile.proof, null)
    assert.ok(!miss.reused.includes('compile'))
  }

  const noProof = planCandidate(
    example(edit, {
      ...warm,
      history: history(
        receipt(
          a,
          a.execute.filter((id) => id !== 'compile')
        )
      )
    })
  )

  assert.deepEqual(noProof.execute, ['compile', 'design'])

  const compile = (snapshot) =>
    operationGraph({
      files: [...snapshot.entries.keys()],
      declarations: [
        operation('binary', ['app.ts'], { runner: 'build', outputs: ['out'] }),
        operation('check', ['bridge.ts'], { needs: ['binary'] })
      ]
    })

  const changed = { 'app.ts': 'new', 'bridge.ts': 'other' }
  const full = planCandidate(example(changed, { compile }))
  const again = planCandidate(
    example(changed, {
      compile,
      identity: identity(2),
      history: history(receipt(full, ['binary']))
    })
  )

  assert.deepEqual(again.execute, ['binary', 'check'])
  assert.deepEqual(again.reused, [])
})
test('later failures, revoked results, duplicated identities, malformed history and earlier attempts fail closed', () => {
  for (const state of [
    'failed',
    'cancelled',
    'revoked',
    'skipped',
    'untrusted'
  ]) {
    const newer = receipt(a, ['sim'])

    newer.identity = identity(2)
    newer.outcomes[0].status = state
    for (const records of [
      [newer, proof],
      [proof, newer]
    ]) {
      const again = planCandidate(
        example(first, { identity: identity(3), history: history(...records) })
      )

      assert.deepEqual(again.execute, ['sim'], state)
    }
  }

  for (const invalid of [
    { ...history(proof), complete: false },
    {
      ...history(proof),

      authenticate: () => false
    },
    history(proof, proof),
    history({ ...proof, conclusion: 'cancelled' }),
    history({ ...proof, identity: { ...proof.identity, request: 33 } })
  ]) {
    assert.deepEqual(
      planCandidate(example(first, { ...warm, history: invalid })).execute,
      a.execute
    )
  }

  assert.deepEqual(
    planCandidate(example(first, { ...warm, identity: identity(1) })).execute,
    a.execute
  )
  assert.deepEqual(
    planCandidate(
      example(first, { ...warm, identity: { ...identity(1), attempt: 2 } })
    ).execute,
    []
  )
})
test('target movement, rebase and force pushes compare the integrated state and keep domains separate', () => {
  const base = { ...fixture, 'bridge.ts': 'target' }
  const candidate = { ...base, 'sim.test.mjs': 'two' }
  const moved = { ...identity(2), base: ref('new base') }
  const result = planCandidate({
    ...warm,
    identity: moved,

    collect: () => ({ base: tree(base), current: tree(candidate) }),

    tools: example().tools,
    compile: example().compile
  })

  assert.deepEqual(result.required, ['sim'])
  assert.deepEqual(result.execute, [])
  for (const patch of [
    { fork: true },
    { repo: 'other/repo' },
    { policy: ref('revoked') },
    { platform: 'arm64' },
    { producer: 'shadow' },
    { domain: 'local', event: 'local' }
  ]) {
    assert.deepEqual(
      planCandidate(
        example(first, { ...warm, identity: { ...moved, ...patch } })
      ).execute,
      a.execute
    )
  }
})
