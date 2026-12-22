import test from 'node:test'
import { checkRejected, checkReplay, checkVariants } from './replay.mjs'

test('failure-replanning: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'failure-replanning'))
test('failure-replanning: reject a plausible but incorrect handoff', (t) =>
  checkRejected(t, 'failure-replanning'))
test('failure-replanning: distinguish equivalent answers from disguised failures', (t) =>
  checkVariants(t, 'failure-replanning'))
