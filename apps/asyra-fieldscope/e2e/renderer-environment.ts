import type { Locator, Page, TestInfo } from '@playwright/test'

export const usesCpuSoftwareRenderer =
  process.env.WEBGL_RENDERER === 'swiftshader' ||
  (process.platform !== 'darwin' && !process.env.WEBGL_RENDERER)

export async function captureReviewImage(
  surface: Page | Locator,
  info: TestInfo,
  filename: string
) {
  if (!usesCpuSoftwareRenderer) {
    await surface.screenshot({ path: info.outputPath(filename) })
  }
}
