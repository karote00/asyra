import { execFileSync } from 'node:child_process'
import { browserTests } from './pull-request-policy.cjs'
import { reporterOptions } from './node-test-reporter.mjs'

if (
  process.env.GITHUB_EVENT_NAME === 'pull_request' ||
  browserTests.size === 0
) {
  throw new Error('Browser discovery requires an explicit nonempty browser run')
}

execFileSync(
  process.execPath,
  ['--test', ...reporterOptions('.'), ...browserTests],
  { stdio: 'inherit' }
)
