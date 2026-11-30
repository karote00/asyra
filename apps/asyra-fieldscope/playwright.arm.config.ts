import { defineConfig } from '@playwright/test'
import config from './playwright.config'

export default defineConfig(config, {
  testMatch: 'arm-bench.spec.ts',
  reporter: [
    ['line'],
    [
      '../../tools/flow-inspector/flow-files/reporters/playwright.cjs',
      { config: 'playwright.arm.config.ts', cwd: '.' }
    ]
  ]
})
