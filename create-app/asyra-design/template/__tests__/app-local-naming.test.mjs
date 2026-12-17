import test from 'node:test'
import { assertLocalNames, ordinarySource } from './source-audits.mjs'

test('App-local code identifiers do not repeat the containing product name', () => {
  assertLocalNames(ordinarySource)
})
