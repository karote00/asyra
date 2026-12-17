import { readFileSync } from 'node:fs'
import { URL } from 'node:url'
import { sourceBoundary, browserBoundary } from './boundary.mjs'

// Only commands that own the current checkout may bind the policy here.
// A tree comparison passes each revision's own policy to the same predicates.
const policy = JSON.parse(
  readFileSync(new URL('../test-cadence.json', import.meta.url), 'utf8')
)
const snapshot = { policy, discovery: policy.browserCadence.discovery }
export const forbiddenSource = sourceBoundary(snapshot)
export const browserSource = browserBoundary(snapshot)
