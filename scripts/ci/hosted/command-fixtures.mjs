import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { commandFixtures } from '../operations/suites.mjs'

const event = process.env.GITHUB_EVENT_NAME
const cadence = process.env.CI_CADENCE

assert.ok(
  (event === 'schedule' && cadence === 'weekly') ||
    (event === 'workflow_dispatch' &&
      ['full', 'weekly', 'release'].includes(cadence))
)
assert.ok(
  commandFixtures.length &&
    new Set(commandFixtures).size === commandFixtures.length
)
execFileSync(
  process.execPath,
  ['--test', '--test-concurrency=1', ...commandFixtures],
  { stdio: 'inherit' }
)
