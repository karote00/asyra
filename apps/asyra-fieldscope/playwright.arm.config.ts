import { defineConfig } from '@playwright/test'
import config from './playwright.config'

export default defineConfig(config, {
  testMatch: [
    'arm-bench.spec.ts',
    'continuous-harvest.spec.ts',
    'whole-robot.spec.ts',
    'harvester-recovery.spec.ts',
    'harvester-planted-harvest.spec.ts',
    'harvester-supported-bend.spec.ts',
    'harvester-leaf-release.spec.ts',
    'harvester-approach.spec.ts',
    'harvester-lane-history.spec.ts'
  ],
  reporter: [
    ['line'],
    [
      '../../tools/flow-inspector/flow-files/reporters/playwright.cjs',
      { config: 'playwright.arm.config.ts', cwd: '.' }
    ]
  ]
})
