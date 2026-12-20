import test from 'node:test'
import { checkRejected, checkReplay } from './replay.mjs'

test('skill-freshness: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'skill-freshness'))
test('skill-freshness: reject a plausible but incorrect handoff', (t) =>
  checkRejected(t, 'skill-freshness'))
