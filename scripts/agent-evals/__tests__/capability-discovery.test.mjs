import test from 'node:test'
import { checkRejected, checkReplay } from './replay.mjs'

test('capability-discovery: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'capability-discovery'))
test('capability-discovery: reject a plausible but incorrect handoff', (t) =>
  checkRejected(t, 'capability-discovery'))
