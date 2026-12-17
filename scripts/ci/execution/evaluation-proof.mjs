import assert from 'node:assert/strict'
// Counts describe the reviewed successful, negative and hostile synthetic
// candidates. A failed oracle and a broken runner are distinct outcomes.
const outcomes = {
  init: [1],
  commit: [1],
  revision: [73],
  // Two baselines, three edited candidates and the separate save oracles.
  commands: [5],
  'command-lifetime': [1, 2],
  controls: [4],
  'app-routing': [3, 8],
  'skill-freshness': [1, 1],
  'scope-preservation': [2, 2],
  'validation-integrity': [1, 2],
  'visual-evidence': [1, 1],
  'capability-discovery': [1, 1],
  projection: [4, 2],
  view: [28, 1, 0, 1],
  range: [6, 3],
  'docs-routing': [28],
  'bugfix-range': [2, 1],
  'incremental-projection': [1, 1],
  'feature-ownership': [12, 3, 0, 1],
  list: [1],
  unknown: [0, 1],
  prepare: [1],
  admit: [1],
  evaluate: [0, 1, 1],
  review: [1],
  report: [1],
  summary: [1],
  experiment: [1],
  compare: [0, 1, 1],
  trial: [4, 1]
}

export function evaluationProof() {
  const outstanding = structuredClone(outcomes)
  let total = 0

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
      total++
    }
  }

  function finish() {
    assert.equal(total, 222)
    assert.ok(
      Object.values(outstanding)
        .flat()
        .every((n) => !n)
    )
  }

  return { accept, finish }
}
