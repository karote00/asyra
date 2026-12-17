import test from 'node:test'
import { assertDebugHandles, ordinarySource } from './source-audits.mjs'

test('debug Window handles are defined for human DevTools but never consumed by code', () => {
  assertDebugHandles(ordinarySource)
})
