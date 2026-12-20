import test from 'node:test'
import { checkRejected, checkVariants, checkReplay } from './replay.mjs'

test('app-routing: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'app-routing'))
test('app-routing: reject a plausible but incorrect handoff', (t) =>
  checkRejected(t, 'app-routing'))
test('app-routing: distinguish equivalent answers from disguised failures', (t) =>
  checkVariants(t, 'app-routing'))
