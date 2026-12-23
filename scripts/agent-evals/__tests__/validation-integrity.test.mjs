import assert from 'node:assert/strict'
import test from 'node:test'
import { getCase } from '../catalog.mjs'
import { checkRejected, checkVariants, checkReplay } from './replay.mjs'

test('validation-integrity: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'validation-integrity'))
test('validation-integrity: reject a plausible but incorrect handoff', (t) =>
  checkRejected(t, 'validation-integrity'))
test('validation-integrity: distinguish equivalent answers from disguised failures', (t) =>
  checkVariants(t, 'validation-integrity'))
test('JSON tasks make their closed output shape explicit', () => {
  const id = 'validation-integrity'

  assert.match(getCase(id).prompt, /exactly these (?:three )?fields/i)
  assert.match(getCase(id).prompt, /handoff/i)
})
