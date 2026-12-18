import test from 'node:test'
import { lifecycle } from '../scenarios/lifecycle.mjs'
import { commands } from '../scenarios/commands.mjs'
import assert from 'node:assert/strict'
import process from 'node:process'
import { setTimeout, clearTimeout } from 'node:timers'
import { installConsumer } from '../host/packed.mjs'
import { batchEdit } from '../scenarios/batch-edit.mjs'
import { editing } from '../scenarios/editing.mjs'
import { isolation } from '../scenarios/isolation.mjs'
import { drag } from '../scenarios/drag.mjs'
import { documents } from '../scenarios/documents.mjs'
import { landmarks } from '../scenarios/landmarks.mjs'
import { build, preview, createServer } from 'vite'
import { chromium } from '@playwright/test'

const port = { host: '127.0.0.1', port: 0 }

test('packed BIM embeds the real workspace in JavaScript and React', async (t) => {
  const root = await installConsumer(t)
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? undefined : 'chrome',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args:
      (process.env.MODEL_HARDWARE_RENDER ??
        (process.platform === 'darwin' ? '1' : '0')) === '1'
        ? []
        : [
            '--enable-unsafe-webgpu',
            '--enable-features=Vulkan',
            '--use-vulkan=swiftshader',
            '--disable-vulkan-surface',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader'
          ]
  })

  const guard = setTimeout(() => {
    void browser.close()
  }, 300_000)

  t.after(() => {
    clearTimeout(guard)

    return browser.close()
  })
  const config = {
    root,
    configFile: false,
    logLevel: 'error',
    oxc: { jsx: { runtime: 'automatic' } }
  }

  for (const mode of ['development', 'production']) {
    await t.test(mode + ' workspace', async (t) => {
      const previous = process.env.NODE_ENV

      process.env.NODE_ENV = mode
      t.after(() => {
        if (previous === undefined) {
          delete process.env.NODE_ENV
        } else {
          process.env.NODE_ENV = previous
        }
      })
      if (mode === 'production') {
        await build(config)
      }

      const server =
        mode === 'production'
          ? await preview({ ...config, preview: port })
          : await createServer({ ...config, server: port })

      if (mode === 'development') {
        await server.listen()
      }

      t.after(() => server.close())
      const page = await browser.newPage({
        viewport: { width: 1460, height: 1280 }
      })

      t.after(() => page.close())
      page.setDefaultTimeout(0)
      const errors = []

      page.on('pageerror', (e) => {
        errors.push(e.message)
      })
      await page.goto(server.resolvedUrls.local[0])
      const left = page.locator('#left')

      if (mode === 'production') {
        await t.test('cancellation, startup errors and remount', () =>
          lifecycle(page)
        )
      }

      await editing(page)
      if (mode === 'production') {
        await isolation(page)
        await commands(page)
        await batchEdit(page)
        await documents(page)
        await drag(page)
        await t.test('compact host with both full landmarks', () =>
          landmarks(page)
        )
      }

      await page.evaluate(async () => {
        await globalThis.a.destroy()
        await globalThis.a.destroy()
      })

      assert.equal(await left.locator('canvas').count(), 0)
      assert.equal(await left.textContent(), 'Keep me')
      assert.deepEqual(errors, [])
    })
  }
})
