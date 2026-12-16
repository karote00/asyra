import cadence from './scripts/ci/test-cadence.json' with { type: 'json' }
import { browserTests } from './scripts/ci/pull-request-policy.cjs'
import sharedLintConfig from './scripts/ci/lint-rules.mjs'
export { sharedLintConfig }

// Use the shared semantic rules for consumer snapshots without evaluating
// their archived standalone configs or importing Git ignores.
export default [
  {
    ignores: [
      '**/e2e/**',
      '**/*.browser.spec.*',
      '**/*.browser-test.*',
      '**/playwright*.config.*',
      '**/playwright-*',
      ...cadence.browserChecks.supportFiles,
      ...cadence.browserChecks.localTests,
      'scripts/__tests__/production-artifacts.browser.test.mjs',
      ...browserTests
    ]
  },
  ...sharedLintConfig
]
