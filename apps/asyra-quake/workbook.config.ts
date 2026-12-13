import { defineConfig } from '@playwright/test'
import base from './playwright.config'
export default defineConfig({
  ...base,
  outputDir: base.outputDir + '-workbook',
  testMatch: '**/workbook.performance.ts',
  testIgnore: [],
  globalTimeout: 100000,
  projects: [
    { name: 'paced' },
    {
      name: 'uncapped',
      use: {
        launchOptions: {
          args: [
            ...(base.use?.launchOptions?.args ?? []),
            '--disable-frame-rate-limit',
            '--disable-gpu-vsync'
          ]
        }
      }
    }
  ]
})
