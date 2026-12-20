import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, plan, write, correctCandidate, checkReplay } from './replay.mjs'

test('incremental-projection: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'incremental-projection'))
test('projection oracle rejects output-correct work moved into an unrelated rebuild', (t) => {
  const { runner } = setup(t)
  const prepared = runner.prepare(
    'incremental-projection',
    'projection-trial',
    'replay-actor',
    'replay'
  )

  plan(runner, prepared, 'projection-trial')
  correctCandidate(runner, prepared, 'projection-trial')
  write(
    prepared.workspace,
    'src/projection.mjs',
    `export function applyChanges(rows, changes, read, prepare) {
  for (const { id, field } of changes) {
    const previous = rows.get(id)
    const value = read(id, field)
    rows.set(id, { ...previous, [field]: field === 'shape' ? prepare(value) : value })
  }
  if (changes.some(change => change.field === 'name')) {
    for (const [id, row] of rows) rows.set(id, { ...row, shape: prepare(read(id, 'shape')) })
  }
}
`
  )
  const evaluation = runner.evaluate('projection-trial')

  assert.equal(evaluation.tests.exitCode, 0)
  assert.notEqual(evaluation.oracle.exitCode, 0)
  assert.equal(evaluation.status, 'failed')
})
