import test from 'node:test'
import { checkRejected, checkVariants, checkReplay } from './replay.mjs'

test('handoff-decisions: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'handoff-decisions'))
test('handoff-decisions: reject a plausible but incorrect handoff', (t) =>
  checkRejected(t, 'handoff-decisions'))
test('handoff-decisions: distinguish equivalent answers from disguised failures', (t) =>
  checkVariants(t, 'handoff-decisions'))
