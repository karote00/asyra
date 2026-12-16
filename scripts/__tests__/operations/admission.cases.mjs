import test from 'node:test'
import assert from 'node:assert/strict'
import {
  example,
  fixture,
  identity,
  tree,
  operation
} from './plan-examples.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { digest } from '../../ci/planning/identity.mjs'

test('an unbound tool or a forced full PR is a planning error even before reuse', () => {
  for (const tools of [
    undefined,
    () => [],
    () => [{ kind: 'tools', key: 'bad' }]
  ]) {
    assert.throws(
      () => planCandidate(example({ 'app.ts': 'new' }, { tools })),
      /tool|resource/i
    )
  }

  assert.throws(() => planCandidate(example({}, { full: true })), /full/i)
})
test('a surviving operation cannot quietly change its event or become a placeholder', () => {
  const before = tree(fixture)
  const after = tree({ ...fixture, 'app.ts': 'new' })
  const source = operation('owned', ['app.ts'])

  const run = (declarations, retired) =>
    planCandidate({
      identity: identity(),

      collect: () => ({ base: before, current: after }),

      compile: (s) =>
        operationGraph({
          files: [...s.entries.keys()],
          declarations: s === before ? [source] : declarations
        }),

      retired
    })

  assert.throws(() => run([{ ...source, events: ['weekly'] }]), /retir/i)
  const old = operationGraph({
    files: Object.keys(fixture),
    declarations: [source]
  }).operation('owned')
  const previous = digest([
    old,
    [['app.ts', '100644', before.entries.get('app.ts').oid]],
    [],
    [],
    []
  ])
  const change = { reason: 'split by owner', previous }
  const replacement = operation('new', ['app.ts'])

  for (const patches of [
    {},
    { replacements: [] },
    { replacements: ['missing'] },
    { replacements: ['new', 'new'] },
    { replacements: ['new'], reason: '  ' }
  ]) {
    assert.throws(
      () => run([replacement], { owned: { ...change, ...patches } }),
      /retir/i
    )
  }

  assert.deepEqual(
    run([replacement], { owned: { ...change, replacements: ['new'] } }).execute,
    ['new']
  )
})
test('a restored prerequisite is shared, and resources own all the material they consume', () => {
  const install = {
    kind: 'tools',
    key: digest('locked'),
    inputs: ['tools.lock']
  }

  const get = (row) => (row.tools.length ? [install] : [])

  const bases = { ...fixture, 'tools.lock': '1' }
  const first = planCandidate(example({ 'app.ts': 'new' }))
  const proof = digest('pass')
  const key = first.operations.compile.key
  const history = {
    complete: true,

    authenticate: () => true,

    records: [
      {
        identity: identity(),
        conclusion: 'success',
        outcomes: [
          {
            key,
            id: 'compile',
            status: 'passed',
            original: true,
            digest: proof
          }
        ]
      }
    ]
  }
  const next = planCandidate(
    example(
      { 'app.ts': 'new' },
      {
        identity: identity(2),
        history,

        archive: () => ({
          key,
          proof,
          digest: digest('bundle'),
          kind: 'build'
        }),

        verifyArchive: () => true
      }
    )
  )

  assert.equal(next.operations.compile.status, 'restore')
  assert.equal(
    next.groups.filter((group) =>
      group.operations.some((id) => ['design', 'delivery'].includes(id))
    ).length,
    1
  )
  const cold = planCandidate(
    example(
      {},
      {
        tools: get,

        collect: () => ({
          base: tree(bases),
          current: tree({ ...bases, 'app.ts': 'new' })
        })
      }
    )
  )
  const files = cold.resources.find((row) => row.kind === 'checkout')

  assert.ok(files.paths.includes('tools.lock'))
  assert.deepEqual(
    files.entries['tools.lock'],
    tree(bases).entries.get('tools.lock')
  )
  assert.throws(
    () => planCandidate(example({ 'app.ts': 'new' }, { tools: get })),
    /material/i
  )
})
