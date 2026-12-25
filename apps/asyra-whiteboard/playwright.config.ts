import { defineConfig } from '@playwright/test'
import { appEnvironment } from './app-environment'
const ownsServer =
  Boolean(process.env.CI) || process.env.CI_SCOPE_REPOSITORY === 'local'
const { url } = appEnvironment(
  'development',
  ownsServer ? (process.env.APP_URL ?? 'http://127.0.0.1:5198') : undefined
)

const port = process.env.E2E_WHITEBOARD_PORT

if (ownsServer && port !== undefined) {
  url.port = port
  if (!port || port === '0' || url.port !== port) {
    throw new Error('Invalid E2E_WHITEBOARD_PORT')
  }
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 0,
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
