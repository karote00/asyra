import { verifyBrowser } from './verify-browser.mjs'
import { modelingFiles } from './modeling-selection.mjs'
import { inspectCases, scopes } from './modeling-cases.mjs'
import assert from 'node:assert/strict'
verifyBrowser('all-modeling', modelingFiles(), (specs) => {
  for (const scope of Object.keys(scopes)) {
    assert.ok(
      inspectCases(scope, specs).passed,
      'Incomplete modeling coverage - ' + scope
    )
  }
})
