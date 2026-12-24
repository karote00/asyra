import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { build } from 'vite'

export async function withAdapter(
  run: (page: import('@playwright/test').Page) => Promise<void>
) {
  const bundle = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: {
        entry: resolve('src/index.ts'),
        name: 'pixiAdapter',
        formats: ['iife']
      }
    }
  })
  const [result] = Array.isArray(bundle) ? bundle : [bundle]

  if (!('output' in result)) {
    throw new Error('Expected a browser bundle')
  }

  const browser = await chromium.launch({ channel: 'chrome' })

  try {
    const page = await browser.newPage()

    await page.addScriptTag({ content: result.output[0].code })
    await run(page)
  } finally {
    await browser.close()
  }
}
