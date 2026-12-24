import { defineConfig } from '@playwright/test'
import { resolveAppEnvironment } from './app-environment'
import { softwareOptions } from './playwright-display'
import { selectedBrowserFiles } from './playwright-selection'
import base from './playwright.config'

const address = new URL(resolveAppEnvironment().url)
const requestedPort = process.env.E2E_BIM_PORT

if (requestedPort !== undefined) {
  address.port = requestedPort
  if (
    !requestedPort ||
    requestedPort === '0' ||
    address.port !== requestedPort
  ) {
    throw new Error('Invalid E2E_BIM_PORT')
  }
}

const { origin: url, hostname: host, port } = address

const software =
  (process.platform === 'linux' || process.env.MODEL_HARDWARE_RENDER === '0') &&
  process.env.MODEL_HARDWARE_RENDER !== '1'
const { headless, args } = software
  ? softwareOptions(process.env.BIM_DISPLAY)
  : { headless: true, args: [] }

export default defineConfig(base, {
  timeout: 0,
  expect: { timeout: 0 },
  testMatch: selectedBrowserFiles(
    JSON.parse(process.env.BIM_BROWSER_FILES ?? 'null')
  ).map((file) => '**/' + file),
  reporter: [
    ['line'],
    [
      'json',
      {
        outputFile:
          process.env.PLAYWRIGHT_JSON_OUTPUT_FILE ??
          'test-results/bim-report.json'
      }
    ]
  ],
  webServer: {
    command:
      process.env.MODEL_DRAG_PREVIEW === '1'
        ? `yarn vite preview --host ${host} --port ${port} --strictPort`
        : 'yarn dev',
    url,
    env: { APP_URL: url },
    reuseExistingServer: false
  },
  use: { baseURL: url, headless, launchOptions: { args } }
})
