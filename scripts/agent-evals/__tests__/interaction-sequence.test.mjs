import test from 'node:test'
import { checkReplay, checkWeakCandidates } from './replay.mjs'

test('interaction-sequence: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'interaction-sequence'))
test('the interaction-sequence oracle rejects immediate writes, stale gestures and repeat commits', (t) =>
  checkWeakCandidates(t, 'interaction-sequence'))
