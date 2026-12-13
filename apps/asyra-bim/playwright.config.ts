import { defineConfig } from '@playwright/test'
import { resolveAppEnvironment } from './app-environment'
const environment = resolveAppEnvironment()

export default defineConfig({
  testDir: './e2e',
  snapshotPathTemplate: '{testDir}/snapshots/{arg}{ext}',
  workers: 1,
  retries: 0,
  timeout: 0,
  expect: { timeout: 0 },
  globalTimeout: 300000,
  reporter: 'line',
  outputDir: './test-results',
  use: {
    baseURL: environment.url,
    viewport: { width: 1440, height: 960 },
    deviceScaleFactor: 1,
    channel: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? undefined : 'chrome',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
      args:
        process.env.MODEL_HARDWARE_RENDER === '1'
          ? []
          : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    },
    screenshot: 'only-on-failure'
  }
})
