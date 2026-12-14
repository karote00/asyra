/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { document } = require('../../flow-files/__tests__/fixtures.cjs')
const { assessCurrentFlows } = require('../current-flows.cjs')
const {
  checkout,
  collectHandoff,
  repairPlan,
  collector
} = require('./flow-checkout.cjs')

function assignedOwner(t, options = {}) {
  const remote = document()

  remote.flowId = 'shipping'
  const shipping = 'docs/shipping/owner.flow.json'
  const owner = remote.definition.nodes[0]

  owner.implementationRefs = ['apps/shop/src', 'tools/shipping.cjs']
  owner.criteria.unshift({
    id: 'checked',
    kind: 'automated',
    title: 'Dispatch order'
  })
  const fixture = checkout(
    t,
    (write, record) => {
      write(collector, 1)
      write('tools/shipping.cjs', 1)
      write(repairPlan, '')
      write(shipping, remote)
      record(remote, 1, 'review', [remote], 'docs/shipping')
      if (!options.current) {
        owner.objective = 'Existing gap'
      }

      remote.current.observations.pop()
      if (options.failed) {
        remote.current.observations[0].status = 'failed'
      }

      write(shipping, remote)
    },
    (doc, write, root) => {
      if (!options.unassigned) {
        fs.writeFileSync(
          path.join(root, repairPlan),
          '## Task 2 - Dispatch\n\n[shipping](../../../../../' +
            shipping +
            ')\n'
        )
      }
    }
  )

  fixture.write('apps/shop/src/promo.ts', 1)

  return { ...fixture, remote, shipping }
}

test('a base owner can retain only unchanged stale and missing gaps on a shared directory', (t) => {
  const { run } = assignedOwner(t)
  const strict = run()

  assert.equal(strict.status, 1)
  assert.match(strict.stdout, /shipping\/review\/checked - stale/)
  assert.match(strict.stdout, /shipping\/review\/accepted - missing/)
  assert.equal(run(collectHandoff), 'result=deferred')
  assert.equal(run(collectHandoff, { mode: 'full' }), 'result=failure')
  assert.equal(run(collectHandoff, { cadence: 'daily' }), 'result=failure')
  const work = []
  const result = run((root, scope, base) =>
    assessCurrentFlows(root, scope, base, (...args) => work.push(args))
  )

  assert.equal(result.deferred[0].task, 'Task 2 - Dispatch')
  assert.equal(
    work.filter(
      ([kind, name]) => kind === 'fingerprint' && name === 'tools/shipping.cjs'
    ).length,
    1
  )
})

test('a deferred owner cannot hide a lost pass, failed observation, reassignment or a direct edit', (t) => {
  for (const options of [
    { current: true },
    { failed: true },
    { unassigned: true }
  ]) {
    assert.equal(
      assignedOwner(t, options).run(collectHandoff),
      'result=failure'
    )
  }

  for (const edit of [
    ({ write }) => write('tools/shipping.cjs', 2),
    ({ write }) => write(repairPlan, 'replacement'),
    ({ write, remote, shipping }) =>
      write(shipping, { ...remote, revision: remote.revision + 1 }),
    ({ write }) => write('apps/shop/src/cart/price.ts', 3)
  ]) {
    const fixture = assignedOwner(t)

    edit(fixture)
    assert.equal(fixture.run(collectHandoff), 'result=failure', String(edit))
  }
})

test('pure clock edits keep inherited gaps visible while a changed assertion stays strict', (t) => {
  const filename = 'apps/shop/src/cart/limit.spec.ts'

  const source = (ms, cost) =>
    "test('order', () => {test.setTimeout(" +
    ms +
    ');expect(cost).toBe(' +
    cost +
    ')})'

  const fixture = checkout(
    t,
    (write) => {
      write(collector, 1)
      write(repairPlan, '')
    },
    (doc, write, root) => {
      fs.writeFileSync(path.join(root, filename), source(500, 3))
    }
  )
  const target = path.join(fixture.root, filename)

  fs.writeFileSync(target, source(0, 3))
  assert.equal(fixture.run(collectHandoff), 'result=deferred')
  assert.equal(
    fixture.run(collectHandoff, { cadence: 'weekly' }),
    'result=failure'
  )
  fs.writeFileSync(target, source(0, 4))
  assert.equal(fixture.run(collectHandoff), 'result=failure')
})

test('an already blocked consumer keeps its upstream clock evidence but cannot inherit an edit', (t) => {
  const filename = 'apps/shop/src/cart/order.spec.ts'
  const dependent = 'apps/shop/flows/shipping.flow.json'
  const downstream = document()

  downstream.flowId = 'shipping'
  downstream.definition.nodes[0].dependsOn = [
    { flowId: 'checkout', nodeId: 'review' }
  ]
  const fixture = checkout(
    t,
    (write) => {
      write(collector, 1)
      write(repairPlan, '')
    },
    (doc, write, root) => {
      fs.writeFileSync(path.join(root, filename), 'test.setTimeout(200)')
      downstream.current.notes = []
      downstream.definition.nodes[0].criteria[0].kind = 'automated'
      downstream.current.observations = [
        {
          ...doc.current.observations[0],
          criterionId: 'accepted',
          executionId: 'shipping-run'
        }
      ]
      write(dependent, downstream)
    }
  )

  fs.writeFileSync(path.join(fixture.root, filename), 'test.setTimeout(0)')

  const inspect = () =>
    fixture.run((root, scope, base) => assessCurrentFlows(root, scope, base))

  const checked = inspect()

  assert.equal(
    checked.checked.find((item) => item.id === 'shipping').status,
    'blocked'
  )
  assert.equal(fixture.run(collectHandoff), 'result=deferred')
  assert.deepEqual(
    checked.deferred.find((item) => item.id === 'shipping').parents,
    ['apps/shop/flows/checkout.flow.json']
  )
  assert.equal(fixture.run(collectHandoff, { mode: 'full' }), 'result=failure')
  const { deliveryOutcome } = require('../flow-review.cjs')
  const child = checked.deferred.find((item) => item.id === 'shipping')
  const plan = {
    mode: 'incremental',
    cadence: 'change',
    changedPaths: [filename]
  }

  for (const invalid of [child.file, 'missing.flow.json']) {
    child.parents = [invalid]
    assert.equal(deliveryOutcome(checked, plan), 'failure')
  }

  downstream.revision++
  fixture.write(dependent, downstream)
  assert.equal(fixture.run(collectHandoff), 'result=failure')
})
