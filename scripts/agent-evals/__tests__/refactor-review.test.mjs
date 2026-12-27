import test from 'node:test'
import { checkRejected, checkReplay, checkVariants } from './replay.mjs'

test('refactor-review: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'refactor-review'))
test('refactor-review: reject a plausible but incorrect handoff', (t) =>
  checkRejected(t, 'refactor-review'))
test('refactor-review: distinguish equivalent answers from disguised failures', (t) =>
  checkVariants(t, 'refactor-review'))
