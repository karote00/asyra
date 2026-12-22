import assert from 'node:assert/strict'
import test from 'node:test'
import { getCase } from '../catalog.mjs'
import { checkRejected, checkReplay, checkVariants } from './replay.mjs'

test('visual-evidence: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'visual-evidence'))
test('visual-evidence: reject a plausible but incorrect handoff', (t) =>
  checkRejected(t, 'visual-evidence'))
test('visual-evidence: distinguish equivalent answers from disguised failures', (t) =>
  checkVariants(t, 'visual-evidence'))
test('JSON tasks make their closed output shape explicit', () => {
  const id = 'visual-evidence'

  assert.match(getCase(id).prompt, /exactly these (?:three )?fields/i)
  assert.match(getCase(id).prompt, /handoff/i)
})
