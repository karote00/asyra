import assert from 'node:assert/strict'

// Test-side comparison of reviewed fixtures with normalized observations.
// Accept arrays so a duplicate invocation cannot disappear in a set or map.
function exact(label, expected, observed) {
  assert.ok(Array.isArray(observed), label)
  assert.equal(new Set(observed).size, observed.length, label + ' duplicate')
  assert.deepEqual([...observed].sort(), [...expected].sort(), label)
}

export function compareWork(expected, actual) {
  const selected = Object.keys(expected.required)

  exact('selection', selected, actual.required)
  exact('dispatch', expected.dispatch, actual.dispatched)
  exact(
    'execution',
    expected.dispatch,
    actual.executions.map((row) => row.id)
  )
  exact(
    'reuse',
    selected.filter((id) => !expected.dispatch.includes(id)),
    actual.reused.map((row) => row.id)
  )
  exact('resources', expected.resources, actual.resources)
  exact('accepted', selected, actual.accepted)
  assert.equal(actual.decisions, 1)
  for (const row of [...actual.executions, ...actual.reused]) {
    const contract = expected.required[row.id]

    assert.equal(row.key, contract.key, row.id)
    assert.equal(row.status, 'passed', row.id)
    exact('cases for ' + row.id, contract.cases, row.cases)
    exact('files for ' + row.id, contract.files, row.files)
  }
}

export function checkReaders(consumers, selected) {
  assert.deepEqual(
    consumers.filter((file) => !selected.includes(file)),
    []
  )
}

export function checkColdContract(sim, tests, installation) {
  assert.deepEqual(tests, [sim])
  assert.equal(installation, 'none')
}

export function checkExclusion(controlAccepted, missingAccepted) {
  assert.equal(controlAccepted, true)
  assert.equal(missingAccepted, false)
}
