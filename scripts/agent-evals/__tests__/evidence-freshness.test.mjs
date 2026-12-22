import test from 'node:test'
import { checkRejected, checkReplay, checkVariants } from './replay.mjs'

test('evidence-freshness: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'evidence-freshness'))
test('evidence-freshness: reject a plausible but incorrect handoff', (t) =>
  checkRejected(t, 'evidence-freshness'))
test('evidence-freshness: distinguish equivalent answers from disguised failures', (t) =>
  checkVariants(t, 'evidence-freshness'))
