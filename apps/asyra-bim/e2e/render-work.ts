import type { Page } from '@playwright/test'
import { trackNativeWork } from './native-work.js'

export async function trackRenderWork(page: Page): Promise<void> {
  await trackNativeWork(page)
  await page.addInitScript(() => {
    window.modelRenderWork = {
      get draws() {
        return window.nativeRenderWork.draws
      },

      get uploads() {
        return window.nativeRenderWork.uploads
      }
    }
  })
}
