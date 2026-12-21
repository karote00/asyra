import assert from 'node:assert/strict'
import test from 'node:test'
import { compareSamples } from '../../ci/acceptance/measure.mjs'

test('paired measurement rejects missing work, mixed policies, lock drift and incomplete sequences', () => {
  const side = (revision) => ({
    revision,
    implementation: revision,
    lock: 'lock',
    file: 'src/sample.ts',
    scenarios: ['cold', 'cross', 'changed', 'identical'].map((name, index) => ({
      name,
      required: ['a', 'b'],
      outcomes: ['a', 'b'].map((id) => ({ id, status: 'passed' })),
      commands: index === 3 ? 0 : 2,
      transferredBytes: 90,
      timings: { planning: 1, worker: 4, validation: 2, total: 7 }
    }))
  })

  const sample = { baseline: side('old'), candidate: side('new') }
  const result = compareSamples([
    sample,
    structuredClone(sample),
    structuredClone(sample)
  ])

  assert.equal(result.cold.candidate.total.median, 7)
  assert.throws(() => compareSamples([]))
  for (const change of [
    (value) => value.scenarios.pop(),
    (value) => value.scenarios[0].required.pop(),
    (value) => value.scenarios[1].outcomes.pop(),
    (value) => (value.scenarios[1].outcomes[0].status = 'failed'),
    (value) => (value.scenarios[2].outcomes[0].id = 'b'),
    (value) => (value.lock = 'different'),
    (value) => (value.implementation = 'old'),
    (value) => (value.file = 'other.ts'),
    (value) => (value.scenarios[0].timings.worker = NaN),
    (value) => value.scenarios[0].commands++,
    (value) => value.scenarios[0].transferredBytes++
  ]) {
    const altered = structuredClone(sample)

    change(altered.candidate)
    assert.throws(() => compareSamples([sample, altered]))
  }
})
