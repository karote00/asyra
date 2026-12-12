import { defineConfig } from '@playwright/test'
import base from './playwright.config'
const args = base.use?.launchOptions?.args ?? []

export default defineConfig({
  ...base,
  outputDir: base.outputDir + '-performance',
  testMatch: '**/performance.spec.ts',
  testIgnore: [],
  globalTimeout: 210000,
  projects: [
    { name: 'paced' },
    { name: 'full-hd', use: { viewport: { width: 1920, height: 1080 } } },
    {
      name: 'uncapped',
      use: {
        launchOptions: {
          args: [...args, '--disable-frame-rate-limit', '--disable-gpu-vsync']
        }
      }
    }
  ]
})
