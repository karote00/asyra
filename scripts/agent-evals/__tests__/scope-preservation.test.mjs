import test from 'node:test'
import { checkRejected, checkVariants, checkReplay } from './replay.mjs'

test('scope-preservation: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'scope-preservation'))
test('scope-preservation: reject a plausible but incorrect handoff', (t) =>
  checkRejected(t, 'scope-preservation'))
test('scope-preservation: distinguish equivalent answers from disguised failures', (t) =>
  checkVariants(t, 'scope-preservation'))
