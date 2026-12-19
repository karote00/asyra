import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkScenarios, readScenarios } from '../editor-scenario-bindings.mjs'

const target = 'apps/example/e2e/action.spec.ts'
const source = '# Test: playwright ' + target + ' :: move\nScenario: Move'
const cases = readScenarios('move.feature', source)
const move = { path: target, name: 'move' }

test('a primary alone cannot stand in for the other checks of a compound scenario', () => {
  const also = '# Also: playwright ' + target + ' :: replay'
  const compound = readScenarios('move.feature', also + '\n' + source)

  assert.throws(() => checkScenarios(compound, [move]), /replay/)
  checkScenarios(compound, [move, { ...move, name: 'replay' }])
  assert.throws(
    () => readScenarios('move.feature', also + '\n\n' + source),
    /orphan/
  )
  assert.throws(
    () =>
      readScenarios(
        'move.feature',
        also.replace('replay', 'move') + '\n' + source
      ),
    /duplicate/
  )
})

test('each scenario has its own test and extra tests are allowed', () => {
  checkScenarios(cases, [move, { ...move, name: 'replay' }])
  assert.throws(() => checkScenarios(cases, []), /distinct test/)
  assert.throws(() => checkScenarios(cases, [move, move]), /distinct test/)
  assert.throws(
    () =>
      checkScenarios([...cases, { ...cases[0], scenario: 'Other' }], [move]),
    /duplicates/
  )
})

test('deleting a binding or adding an unbound outline fails collection', () => {
  assert.throws(
    () => readScenarios('move.feature', 'Scenario: Move'),
    /binding/
  )
  assert.throws(
    () => readScenarios('move.feature', source + '\nScenario Outline: Other'),
    /binding/
  )
  assert.throws(
    () =>
      readScenarios('move.feature', source.replace(target, 'apps/a/../test')),
    /invalid/
  )
})
