import { defineConfig } from '@playwright/test'
import { appEnvironment } from './app-environment'
const ownsServer = Boolean(process.env.CI)
const { url } = appEnvironment(
  'development',
  ownsServer ? (process.env.APP_URL ?? 'http://127.0.0.1:5198') : undefined
)

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  forbidOnly: ownsServer,
  webServer: ownsServer
    ? {
        command: 'yarn dev',
        url: url.href,
        env: { APP_URL: url.href },
        reuseExistingServer: false,
        timeout: 60000
      }
    : undefined,
  use: {
    channel: 'chrome',
    baseURL: url.href,
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  outputDir: 'test-results'
})
