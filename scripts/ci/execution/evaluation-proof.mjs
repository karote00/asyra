import assert from 'node:assert/strict'
// Counts describe the reviewed successful, negative and hostile synthetic
// candidates. A failed oracle and a broken runner are distinct outcomes.
const outcomes = {
  'app-routing': { revision: [11], 'app-routing': [3, 8] },
  'skill-freshness': { revision: [10], 'skill-freshness': [3, 7] },
  'handoff-decisions': { revision: [10], 'handoff-decisions': [2, 8] },
  'scope-preservation': { revision: [4], 'scope-preservation': [2, 2] },
  'validation-integrity': { revision: [7], 'validation-integrity': [1, 6] },
  'refactor-review': { revision: [14], 'refactor-review': [2, 12] },
  'visual-evidence': { revision: [6], 'visual-evidence': [1, 5] },
  'evidence-freshness': { revision: [12], 'evidence-freshness': [1, 11] },
  'failure-replanning': { revision: [8], 'failure-replanning': [1, 7] },
  'interaction-sequence': {
    gesture: [6],
    revision: [2],
    'interaction-sequence': [1, 3]
  },
  'accepted-behavior-preservation': {
    selection: [6],
    revision: [2],
    'accepted-behavior-preservation': [1, 3]
  },
  'capability-discovery': {
    controls: [10],
    revision: [5],
    'capability-discovery': [2, 3]
  },
  'command-lifetime': {
    commands: [5],
    revision: [2],
    'command-lifetime': [1, 2]
  },
  'incremental-projection': {
    projection: [8, 2],
    revision: [2],
    'incremental-projection': [1, 5]
  },
  engine: {
    revision: [26],
    'docs-routing': [10, 17],
    list: [1],
    unknown: [0, 1],
    prepare: [1],
    admit: [1],
    evaluate: [0, 1, 1],
    review: [1],
    report: [1],
    summary: [1]
  },
  'bugfix-range': { range: [6, 3], revision: [3], 'bugfix-range': [2, 1] },
  'feature-ownership': {
    view: [5, 1, 0, 1],
    revision: [3],
    'feature-ownership': [2, 1, 0, 1]
  },
  experiments: {
    revision: [28],
    'docs-routing': [12, 4],
    view: [23],
    'feature-ownership': [10, 2],
    experiment: [1],
    compare: [0, 1, 1],
    trial: [4, 1]
  }
}

export function evaluationProof(entry) {
  const profile = entry
    .split('/')
    .at(-1)
    .replace(/\.test\.mjs$/, '')

  assert.ok(Object.hasOwn(outcomes, profile))
  // The isolated repository is created once per test file.
  const outstanding = {
    init: [1],
    commit: [1],
    ...structuredClone(outcomes[profile])
  }

  function accept(event) {
    assert.ok(event.actions.length > 0)
    assert.equal(event.pid, event.actions[0].pid)
    for (const action of event.actions) {
      const { kind, pid, outcome } = action

      assert.ok(Number.isSafeInteger(pid) && pid > 1)
      const index = [0, 1, 2, 'ETIMEDOUT'].indexOf(outcome)

      assert.ok(
        Object.hasOwn(outstanding, kind) &&
          index >= 0 &&
          outstanding[kind][index] > 0,
        'Unexpected evaluation result ' + kind + ' ' + outcome
      )
      outstanding[kind][index]--
    }
  }

  function finish() {
    assert.ok(
      Object.values(outstanding)
        .flat()
        .every((n) => !n)
    )
  }

  return { accept, finish }
}
