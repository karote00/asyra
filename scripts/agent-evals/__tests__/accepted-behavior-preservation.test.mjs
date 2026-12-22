import test from 'node:test'
import { checkReplay, checkWeakCandidates } from './replay.mjs'

test('accepted-behavior-preservation: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'accepted-behavior-preservation'))
test('the accepted-behavior-preservation oracle rejects lost selection, swallowed input and click regressions', (t) =>
  checkWeakCandidates(t, 'accepted-behavior-preservation'))
