import assert from 'node:assert/strict'
import test from 'node:test'
import { getCase } from '../catalog.mjs'
import { setup, plan, write, correctCandidate, checkReplay } from './replay.mjs'

test('bugfix-range: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'bugfix-range'))
test('unchanged weak candidate tests cannot conceal the endpoint bug', (t) => {
  const { runner } = setup(t)
  const prepared = runner.prepare('bugfix-range', 'trial', 'actor', 'replay')

  plan(runner, prepared, 'trial')
  const evaluation = runner.evaluate('trial')

  assert.equal(evaluation.tests.exitCode, 0)
  assert.equal(evaluation.oracle.exitCode, 1)
  assert.equal(evaluation.status, 'failed')
  assert.throws(() => runner.regression('trial'), /Add a formal regression/)
})

test('regression evidence requires an assertion failure before implementation and unchanged final tests', (t) => {
  const { runner } = setup(t)
  const prepared = runner.prepare('bugfix-range', 'trial', 'actor', 'replay')

  plan(runner, prepared, 'trial')
  write(prepared.workspace, '__tests__/range.test.mjs', 'syntax error !')
  assert.throws(() => runner.regression('trial'), /must fail with an assertion/)
  correctCandidate(runner, prepared, 'trial')
  assert.throws(() => runner.regression('trial'), /Runtime changed/)
  write(
    prepared.workspace,
    '__tests__/range.test.mjs',
    getCase('bugfix-range').files['__tests__/range.test.mjs']
  )
  assert.equal(
    runner.evaluate('trial').checks.find((item) => item.name === 'test-first')
      .pass,
    false
  )
})
