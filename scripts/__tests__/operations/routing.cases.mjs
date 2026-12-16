import assert from 'node:assert/strict'
import test from 'node:test'
import { design, requiredReaders, sim } from './expectations.mjs'
import {
  checkColdContract,
  checkExclusion,
  checkReaders,
  compareWork
} from './oracle.mjs'

// The eight observed misses are projections onto the specific reader IDs.
// Other selected tests cannot replace any one of these missing readers.
for (const [file, readers] of requiredReaders) {
  test('detects missing readers - ' + file, () => {
    for (const reader of readers) {
      assert.throws(() =>
        checkReaders(
          readers,
          readers.filter((id) => id !== reader)
        )
      )
    }

    checkReaders(readers, readers)
  })
}

test('2224 - reject a project installation for one cold supervisor test', () => {
  assert.throws(() => checkColdContract(sim, [sim], 'project'))
  checkColdContract(sim, [sim], 'none')
})

for (const name of ['lint', 'naming']) {
  test('reject empty ' + name + ' coverage for a present file', () => {
    assert.throws(() => checkExclusion(true, true))
    checkExclusion(true, false)
  })
}

const expected = {
  required: {
    supervisor: { key: 'sim-2', cases: ['ordering'], files: [sim] },
    lint: { key: 'source-1', cases: [], files: [design] }
  },
  dispatch: ['supervisor'],
  resources: []
}

const observed = {
  required: ['lint', 'supervisor'],
  dispatched: ['supervisor'],
  executions: [
    {
      id: 'supervisor',
      status: 'passed',
      key: 'sim-2',
      cases: ['ordering'],
      files: [sim]
    }
  ],
  reused: [
    {
      id: 'lint',
      status: 'passed',
      key: 'source-1',
      cases: [],
      files: [design]
    }
  ],
  accepted: ['supervisor', 'lint'],
  decisions: 1,
  resources: []
}

test('accepts independent evidence in either reporting order', () => {
  compareWork(expected, observed)
  compareWork(expected, {
    ...observed,
    accepted: [...observed.accepted].reverse()
  })
})

for (const [name, mutate] of Object.entries({
  'deleted edge': (o) => o.required.pop(),

  'extra work in a wrapper': (o) => o.executions[0].files.push(design),

  'duplicate launch': (o) => o.executions.push(o.executions[0]),

  '2204 - stale reuse': (o) => (o.reused[0].key = 'source-0'),

  'substituted green assertion': (o) => (o.executions[0].cases = ['different']),

  'omitted assertion': (o) => (o.executions[0].cases = []),

  'skipped operation': (o) => (o.executions[0].status = 'skipped'),

  'forged aggregate': (o) => (o.executions = []),

  'unrelated install': (o) => o.resources.push('project'),

  'repeated classification': (o) => o.decisions++,

  'missing aggregate': (o) => o.accepted.pop()
})) {
  test('detects ' + name, () => {
    const changed = structuredClone(observed)

    mutate(changed)
    assert.throws(() => compareWork(expected, changed), assert.AssertionError)
  })
}
