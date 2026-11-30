import { defineConfig } from '@playwright/test'
import { appEnvironment } from './app-environment'
const { url } = appEnvironment()

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: {
    channel: 'chrome',
    baseURL: url.href,
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  outputDir: 'test-results'
})
