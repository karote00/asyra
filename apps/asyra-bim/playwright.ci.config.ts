import { defineConfig } from '@playwright/test'
import { resolveAppEnvironment } from './app-environment'
import { softwareOptions } from './playwright-display'
import { selectedBrowserFiles } from './playwright-selection'
import base from './playwright.config'

const { url, host, port } = resolveAppEnvironment()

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
    reuseExistingServer: false
  },
  use: { headless, launchOptions: { args } }
})
