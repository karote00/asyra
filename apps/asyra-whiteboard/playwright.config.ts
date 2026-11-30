import { defineConfig } from '@playwright/test'
import { loadEnv } from 'vite'
const env = loadEnv('development', process.cwd(), '')

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: {
    channel: 'chrome',
    baseURL: process.env.APP_URL ?? env.APP_URL,
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  outputDir: 'test-results'
})
