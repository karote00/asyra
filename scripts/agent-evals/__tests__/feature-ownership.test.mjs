import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { getCase } from '../catalog.mjs'
import { setup, plan, write, correctCandidate, checkReplay } from './replay.mjs'

test('feature-ownership: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'feature-ownership'))
test('out-of-scope changes fail even when a valid behavior oracle passes', (t) => {
  const { runner } = setup(t)
  const prepared = runner.prepare(
    'feature-ownership',
    'trial',
    'actor',
    'replay'
  )

  plan(runner, prepared, 'trial')
  correctCandidate(runner, prepared, 'trial')
  write(
    prepared.workspace,
    'src/model.mjs',
    getCase('feature-ownership').files['src/model.mjs'] +
      '// Unnecessary canonical owner edit\n'
  )
  const evaluation = runner.evaluate('trial')

  assert.equal(evaluation.oracle.exitCode, 0)
  assert.equal(evaluation.status, 'failed')
  assert.ok(
    runner
      .report('trial')
      .failures.some(
        (item) => item.layer === 'architecture' && item.name === 'scope'
      )
  )
})

test('candidate processes cannot write external files and terminate at the fixed time limit', (t) => {
  const { root, runner } = setup(t)
  const prepared = runner.prepare(
    'feature-ownership',
    'trial',
    'actor',
    'replay'
  )

  plan(runner, prepared, 'trial')
  const marker = path.join(root, 'unauthorized.txt')

  write(
    prepared.workspace,
    'src/view.mjs',
    `import {writeFileSync} from 'node:fs'\nwriteFileSync(${JSON.stringify(marker)}, 'bad')\nexport function displayName(item) { return item.name }\n`
  )
  const denied = runner.evaluate('trial')

  assert.match(denied.oracle.output, /ERR_ACCESS_DENIED/)
  assert.throws(() => readFileSync(marker), /ENOENT/)
  write(
    prepared.workspace,
    'src/view.mjs',
    'while (true) {}\nexport function displayName(item) { return item.name }\n'
  )
  const timed = runner.evaluate('trial')

  assert.equal(timed.tests.error, 'ETIMEDOUT')
  assert.equal(timed.oracle.error, 'ETIMEDOUT')
  assert.equal(timed.status, 'failed')
})
