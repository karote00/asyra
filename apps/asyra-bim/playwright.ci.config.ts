import { defineConfig } from '@playwright/test'
import { resolveAppEnvironment } from './app-environment'
import base from './playwright.config'

const { url, host, port } = resolveAppEnvironment()

export default defineConfig(base, {
  timeout: 0,
  expect: { timeout: 0 },
  testMatch: JSON.parse(process.env.BIM_BROWSER_FILES ?? '[]').map(
    (file: string) => '**/' + file
  ),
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
  use: {
    launchOptions: {
      args:
        (process.platform === 'linux' ||
          process.env.MODEL_HARDWARE_RENDER === '0') &&
        process.env.MODEL_HARDWARE_RENDER !== '1'
          ? [
              '--enable-unsafe-webgpu',
              '--enable-features=Vulkan',
              '--use-vulkan=swiftshader',
              '--disable-vulkan-surface',
              '--use-angle=swiftshader',
              '--enable-unsafe-swiftshader'
            ]
          : []
    }
  }
})
