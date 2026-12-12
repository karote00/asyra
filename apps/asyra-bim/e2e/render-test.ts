import { test as base } from '@playwright/test'

export { expect, type Page, type TestInfo } from '@playwright/test'

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      if (location.protocol === 'http:') {
        const url = '/e2e/fixtures/render-counters.ts'

        void import(url)
      }
    })
    await use(page)
  }
})
