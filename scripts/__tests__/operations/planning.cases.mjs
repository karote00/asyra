import test from 'node:test'
import assert from 'node:assert/strict'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import {
  tree,
  operation,
  fixture,
  graph,
  example,
  identity
} from './plan-examples.mjs'

test('an intact source check proves its schedule transition once and still runs in periodic plans', () => {
  const file = 'sim.test.mjs'
  const id = 'test:' + file

  function plan(before, after, event = 'pr', change = {}) {
    const scheduled = ['daily', 'weekly'].includes(event)

    return planCandidate(
      example(
        { 'bridge.ts': after, ...change },
        {
          identity: scheduled
            ? {
                ...identity(),
                event,
                domain: 'scheduled',
                period: '2026-12-20'
              }
            : identity(),

          compile(snapshot) {
            const events =
              snapshot.read('bridge.ts') === 'glue' ? before : after

            return operationGraph({
              files: [...snapshot.entries.keys()],
              declarations: [
                operation(id, [file, 'bridge.ts'], {
                  runner: 'node',
                  args: ['--test', file],
                  events: events.split(',')
                })
              ]
            })
          }
        }
      )
    )
  }

  const change = 'local,main,pr'
  const daily = 'daily,weekly'
  const weekly = 'weekly'

  for (const schedule of [daily, weekly]) {
    assert.deepEqual(plan(change, schedule).execute, [id])
    assert.deepEqual(plan(schedule, schedule).execute, [])
    assert.deepEqual(plan(schedule, schedule, 'weekly').execute, [id])
    assert.throws(
      () => plan(change, schedule, 'pr', { [file]: 'replaced' }),
      /Undeclared retirement/
    )
  }

  assert.deepEqual(plan(daily, daily, 'daily').execute, [id])
  assert.deepEqual(plan(weekly, weekly, 'daily').execute, [])
  assert.throws(() => plan(change, 'manual'), /Undeclared retirement/)
})

test('single impact decision takes place before jobs and after literal ignore-only detection', () => {
  let calls = 0

  for (const change of [
    {},
    { '.gitignore': 'fresh' },
    { 'a/.gitignore': 'new' }
  ]) {
    const result = planCandidate(
      example(change, {
        collect() {
          calls++

          return {
            base: tree(fixture),
            current: tree({ ...fixture, ...change })
          }
        },

        compile() {
          assert.fail('unnecessary parser')
        }
      })
    )

    assert.deepEqual(result.groups, [])
    assert.deepEqual(result.resources, [])
    assert.deepEqual(result.required, [])
  }

  assert.equal(calls, 3)
})
test('mixed changes retain existing obligations independent of input order, share build and cannot omit a sibling', () => {
  const changes = {
    'sim.test.mjs': 'two',
    'bridge.ts': 'change',
    '.gitignore': 'new'
  }
  let collections = 0
  const input = example(changes)
  const result = planCandidate({
    ...input,

    collect() {
      collections++

      return input.collect()
    }
  })

  assert.equal(collections, 1)
  assert.deepEqual(result.required, ['delivery', 'design', 'sim'])
  assert.deepEqual(result.prepare, ['compile'])
  assert.deepEqual(result.execute, ['compile', 'delivery', 'design', 'sim'])
  assert.deepEqual(
    result,
    planCandidate(
      example(Object.fromEntries(Object.entries(changes).reverse()))
    )
  )
  const simple = planCandidate(example({ 'sim.test.mjs': 'two' }))

  assert.deepEqual(simple.execute, ['sim'])
  assert.deepEqual(
    simple.resources.map((r) => r.kind),
    ['checkout']
  )
  assert.deepEqual(simple.resources[0].paths, ['sim.test.mjs'])
})
test('affected operations compare actual context, optional inputs, directory names and former edges', () => {
  const given = {
    'main.js': 'first',
    'data/optional.txt': 'previous',
    'data/other.txt': 'a'
  }

  const compile = (snapshot) => {
    const files = [...snapshot.entries.keys()]
    const optional = files.includes('data/optional.txt')

    return operationGraph({
      files,
      declarations: [
        operation(
          'optional',
          ['main.js'],
          optional
            ? { presence: ['data/optional.txt'] }
            : { absent: ['data/optional.txt'] }
        ),
        operation('read', ['main.js', 'data/*.txt']),
        operation('observe', ['main.js'], { presence: ['data'] })
      ]
    })
  }

  const select = (next) =>
    planCandidate({
      identity: identity(),

      collect: () => ({ base: tree(given), current: tree(next) }),

      compile
    }).required

  assert.deepEqual(select({ ...given, 'data/optional.txt': 'other' }), ['read'])
  assert.deepEqual(select({ ...given, 'data/new.txt': 'new' }), ['read'])
  const renamed = { ...given, 'data/.gitignore': 'previous' }

  delete renamed['data/optional.txt']
  assert.deepEqual(select(renamed), ['optional', 'read'])
})
test('blanket exclusions, malformed Git modes, unknown paths, and disappearing checks block the candidate', () => {
  for (const changes of [
    { 'unknown.xyz': 'new' },
    { 'app.ts': { oid: 'bad', mode: '120000', size: 1 } }
  ]) {
    assert.throws(() => planCandidate(example(changes)))
  }

  const before = tree(fixture)
  const after = tree({ ...fixture, 'app.ts': 'new' })

  assert.throws(
    () =>
      planCandidate({
        identity: identity(),

        tools: example().tools,

        collect: () => ({ base: before, current: after }),

        compile: (snapshot) =>
          snapshot === before
            ? graph(before)
            : operationGraph({
                files: [...after.entries.keys()],
                declarations: [operation('only', ['app.ts'])]
              })
      }),
    /retir/i
  )
})
test('every changed runner input and project dependency affects exactly its own keys', () => {
  const a = planCandidate(example({ 'app.ts': 'second' }))

  assert.deepEqual(a.required, [
    'delivery',
    'dependency',
    'design',
    'lint',
    'naming'
  ])
  const b = planCandidate(
    example({ 'app.ts': 'second', 'sim.test.mjs': 'two' })
  )

  for (const id of a.required) {
    assert.equal(a.operations[id].key, b.operations[id].key, id)
  }

  const c = planCandidate(example({ 'app.ts': 'third' }))

  for (const id of a.required) {
    assert.notEqual(a.operations[id].key, c.operations[id].key, id)
  }
})
