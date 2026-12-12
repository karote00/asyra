import { defineConfig } from '@playwright/test'
import base from './playwright.config'
const args = base.use?.launchOptions?.args ?? []

export default defineConfig({
  ...base,
  outputDir: base.outputDir + '-performance',
  testIgnore: [],
  testMatch: '**/performance.spec.ts',
  globalTimeout: 160000,
  projects: [
    { name: 'paced' },
    { name: 'full-hd', use: { viewport: { width: 1920, height: 1080 } } },
    ...['uncapped', 'interactive'].map((name) => ({
      name,
      use: {
        launchOptions: {
          args: [...args, '--disable-frame-rate-limit', '--disable-gpu-vsync']
        }
      }
    }))
  ]
})
