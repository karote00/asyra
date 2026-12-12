import { defineConfig } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { resolve, dirname } from 'node:path'

const main = dirname(
  execFileSync(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { encoding: 'utf8' }
  ).trim()
)
const baseURL = 'http://127.0.0.1:5196'

export default defineConfig({
  testDir: 'e2e',
  outputDir: resolve(main, 'tmp/relief-console/e2e'),
  testIgnore: '**/performance.spec.ts',
  retries: 0,
  workers: 1,
  timeout: 0,
  globalTimeout: 150000,
  maxFailures: 1,
  reporter: 'line',
  use: {
    channel: 'chrome',
    locale: 'en-US',
    baseURL,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    launchOptions: {
      args: process.platform === 'darwin' ? ['--use-angle=metal'] : []
    },
    screenshot: 'only-on-failure'
  },
  webServer: {
    command: '../../node_modules/.bin/vite preview',
    url: baseURL,
    reuseExistingServer: true,
    timeout: 30000
  }
})
