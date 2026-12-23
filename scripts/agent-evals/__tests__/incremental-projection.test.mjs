import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, plan, write, correctCandidate, checkReplay } from './replay.mjs'

test('incremental-projection: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'incremental-projection'))

const mistakes = [
  [
    'rebuild unrelated shapes after a rename',
    `if (changes.some(change => change.field === 'name')) {
    for (const [id, row] of rows) rows.set(id, { ...row, shape: prepare(read(id, 'shape')) })
  }`
  ],
  [
    'repeat geometry preparation without reading the source',
    'if (!changes.length) for (const row of rows.values()) prepare(row.shape.size)'
  ],
  ['discard all rows on an empty batch', 'if (!changes.length) rows.clear()'],
  [
    'replace unchanged rows with identical copies',
    'if (!changes.length) for (const [id, row] of rows) rows.set(id, { ...row })'
  ],
  [
    'reset positions in place on an empty batch',
    'if (!changes.length) for (const row of rows.values()) row.position = 0'
  ]
]

test('projection oracle rejects incorrect work or state after candidate tests pass', (t) => {
  const { runner } = setup(t)
  const prepared = runner.prepare(
    'incremental-projection',
    'projection-trial',
    'replay-actor',
    'replay'
  )

  plan(runner, prepared, 'projection-trial')
  correctCandidate(runner, prepared, 'projection-trial')
  for (const [name, mistake] of mistakes) {
    write(
      prepared.workspace,
      'src/projection.mjs',
      `export function applyChanges(rows, changes, read, prepare) {
  for (const { id, field } of changes) {
    const previous = rows.get(id)
    const value = read(id, field)
    rows.set(id, { ...previous, [field]: field === 'shape' ? prepare(value) : value })
  }
  ${mistake}
}
`
    )
    const { tests, oracle, status } = runner.evaluate('projection-trial')

    assert.equal(tests.exitCode, 0, name)
    assert.equal(oracle.exitCode, 1, name)
    assert.match(oracle.output, /AssertionError/, name)
    assert.equal(status, 'failed', name)
  }
})
