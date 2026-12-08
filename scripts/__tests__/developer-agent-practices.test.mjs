import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { URL } from 'node:url'

const guide = readFileSync(
  new URL('../../docs/public/start/custom-composition.md', import.meta.url),
  'utf8'
)
const code = guide.match(
  /<!-- executable: narrow-ui-observation -->\s*```js\n([\s\S]*?)\n```/
)

assert.ok(code, 'The public guide must ship its executable observation example')
const { observeSelectedValue } = await import(
  `data:text/javascript;base64,${Buffer.from(code[1]).toString('base64')}`
)

function source(initial) {
  let current = initial
  const listeners = new Set()

  return {
    listeners,

    getValue: () => current,

    subscribe(callback) {
      listeners.add(callback)
      callback(current)

      return { unsubscribe: () => listeners.delete(callback) }
    },

    emit(value) {
      current = value
      for (const callback of listeners) {
        callback(value)
      }
    }
  }
}

function verifyObserver(observe) {
  const other = { name: 'B', x: 2 }
  const subject = source({ a: { name: 'A', x: 1 }, b: other })
  const values = []
  const stop = observe(
    subject,
    (rows) => rows.a?.name ?? null,
    (value) => values.push(value)
  )

  assert.deepEqual(values, ['A'])
  subject.emit({ a: { name: 'A', x: 3 }, b: other })
  assert.deepEqual(
    values,
    ['A'],
    'An unrelated field must not notify this control'
  )
  subject.emit({ a: { name: 'Renamed', x: 3 }, b: other })
  subject.emit({ a: { name: 'A', x: 1 }, b: other })
  subject.emit({ b: other })
  assert.deepEqual(values, ['A', 'Renamed', 'A', null])
  stop()
  stop()
  assert.equal(subject.listeners.size, 0)
  subject.emit({ a: { name: 'Retired', x: 0 } })
  assert.equal(values.length, 4)
}

test('portable UI consumer preserves selected-field notifications, reversal, removal and cleanup', () => {
  verifyObserver(observeSelectedValue)
})

test('the same oracle rejects broad notification and retained stale subscriptions', () => {
  assert.throws(
    () =>
      verifyObserver((subject, select, notify) => {
        const subscription = subject.subscribe((value) => notify(select(value)))

        return () => subscription.unsubscribe()
      }),
    /unrelated field/
  )
  assert.throws(
    () =>
      verifyObserver((subject, select, notify) => {
        observeSelectedValue(subject, select, notify)

        return () => undefined
      }),
    /1 !== 0/
  )
})

test('replacement uses a new binding and never reuses the retired subject', () => {
  const old = source(1)
  const next = source(7)
  const seen = []
  const stop = observeSelectedValue(
    old,
    (value) => value,
    (value) => seen.push(value)
  )

  stop()
  const stopNext = observeSelectedValue(
    next,
    (value) => value,
    (value) => seen.push(value)
  )

  old.emit(99)
  next.emit(8)
  assert.deepEqual(seen, [1, 7, 8])
  stopNext()
  assert.equal(next.listeners.size, 0)
})

const deltaCode = guide.match(
  /<!-- executable: field-delta-projection -->\s*```js\n([\s\S]*?)\n```/
)

assert.ok(deltaCode, 'The public guide must ship its executable delta example')
const { applyFieldChanges } = await import(
  `data:text/javascript;base64,${Buffer.from(deltaCode[1]).toString('base64')}`
)

function verifyProjection(apply, size) {
  const model = new Map(
    Array.from({ length: size }, (_, i) => [
      String(i),
      { name: `Item ${i}`, position: i, shape: i + 1 }
    ])
  )
  const rows = new Map(
    [...model].map(([id, value]) => [
      id,
      { ...value, shape: { size: value.shape } }
    ])
  )
  const sibling = rows.get('1')
  const topology = rows.get('0').shape
  const reads = []
  const builds = []
  const deliveries = []

  const run = (changes) =>
    apply(
      rows,
      changes,
      (id, field) => {
        reads.push([id, field])

        return model.get(id)[field]
      },
      (value) => {
        builds.push(value)

        return { size: value }
      },
      (id, delta) => deliveries.push([id, delta])
    )

  for (const position of [4, 9, 0]) {
    reads.length = 0
    deliveries.length = 0
    model.get('0').position = position
    run([{ id: '0', field: 'position' }])
    assert.equal(rows.get('0').position, position)
    assert.deepEqual(
      reads,
      [['0', 'position']],
      'Position must read only its dependency'
    )
    assert.deepEqual(
      deliveries,
      [['0', { position }]],
      'Render input must retain field detail'
    )
    assert.equal(rows.get('0').shape, topology)
    assert.equal(rows.get('1'), sibling)
    assert.equal(builds.length, 0)
  }

  model.get('0').name = 'Renamed'
  model.get('1').shape = 99
  reads.length = 0
  run([
    { id: '0', field: 'name' },
    { id: '1', field: 'shape' }
  ])
  assert.equal(rows.get('0').name, 'Renamed')
  assert.equal(rows.get('0').shape, topology)
  assert.deepEqual(rows.get('1').shape, { size: 99 })
  assert.deepEqual(builds, [99])
  assert.deepEqual(reads, [
    ['0', 'name'],
    ['1', 'shape']
  ])
  reads.length = 0
  run([])
  assert.deepEqual(reads, [])
}

test('field deltas preserve topology and bound work at small and large sizes', () => {
  for (const size of [2, 40000]) {
    verifyProjection(applyFieldChanges, size)
  }
})

test('dependency oracle rejects broad reads and full-row delivery despite correct output', () => {
  assert.throws(
    () =>
      verifyProjection((rows, changes, read, prepare, deliver) => {
        for (const id of rows.keys()) {
          read(id, 'shape')
        }

        applyFieldChanges(rows, changes, read, prepare, deliver)
      }, 2),
    /only its dependency/
  )
  assert.throws(
    () =>
      verifyProjection((rows, changes, read, prepare, deliver) => {
        applyFieldChanges(rows, changes, read, prepare, (id) =>
          deliver(id, rows.get(id))
        )
      }, 2),
    /retain field detail/
  )
})
