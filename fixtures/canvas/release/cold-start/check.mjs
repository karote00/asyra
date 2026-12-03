import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { verifyAutosavedRectangle } from '../../__tests__/autosaved-rectangle.mjs'
import { verifyPositionSidebar } from '../../__tests__/position-sidebar.mjs'
import { requirements } from './cases.mjs'

async function verifyTickets(page) {
  const host = page.locator('asyra-design')
  const add = page.getByRole('button', { name: 'Add ticket', exact: true })
  const undo = page.getByRole('button', { name: 'Undo', exact: true })

  await expect(add).toBeEnabled()
  await expect(
    host.locator('[data-workspace-host]').getByTestId('tool-rectangle')
  ).toBeHidden()

  const ids = () => host.evaluate((el) => el.editor.getLayers().ids)

  const previous = await ids()

  await add.click()

  const selected = () =>
    host.evaluate((el) => Array.from(el.editor.getSelection()))

  await expect.poll(selected).toHaveLength(1)
  const [id] = await selected()

  assert.ok(!previous.includes(id))

  const status = () =>
    host.evaluate(
      (el, id) => el.editor?.getElementProperties(id, ['status'])?.status,
      id
    )

  await expect.poll(status).toBe('open')
  await expect
    .poll(() =>
      host.evaluate((el) => {
        let state
        const stop = el.editor.observe('localSave', (current) => {
          state = current
        })

        stop()

        return state
      })
    )
    .toBe('saved')
  await page.reload()
  await expect.poll(status).toBe('open')
  const restored = await ids()

  await add.click()
  await expect.poll(async () => (await ids()).length).toBe(restored.length + 1)
  await undo.click()
  await expect.poll(ids).toEqual(restored)
}

const cwd = await fs.realpath(process.argv[2])
const run = path.dirname(cwd)
const scratch = await fs.realpath(
  fileURLToPath(new URL('../../../../tmp/', import.meta.url))
)

assert.equal(
  path.dirname(run),
  scratch,
  'Use the trial directory printed by prepare.mjs'
)
assert.ok(path.basename(run).startsWith('design-cold-start-'))
const id = path.basename(cwd)

assert.ok(Object.hasOwn(requirements, id), 'Choose a prepared trial app')
assert.equal(
  (await fs.readFile(path.join(cwd, 'REQUEST.txt'), 'utf8')).trim(),
  requirements[id]
)
execFileSync('npm', ['run', 'build'], {
  cwd,
  stdio: 'inherit',
  env: { ...process.env, npm_config_cache: path.join(run, 'npm-cache') }
})
const server = await preview({
  root: cwd,
  configFile: false,
  logLevel: 'error',
  preview: { port: 0, host: '127.0.0.1' }
})
let browser

try {
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } })
  const errors = []

  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(10000)
  await page.goto(server.resolvedUrls.local[0])
  if (id === 'autosave') {
    await verifyAutosavedRectangle(page, { checkHistory: true })
  }

  if (id === 'sidebar') {
    await verifyPositionSidebar(page)
  }

  if (id === 'tickets') {
    await verifyTickets(page)
  }

  assert.deepEqual(errors, [])
  process.stdout.write('PASS ' + id + '\n')
} finally {
  await browser?.close()
  await server.close()
}
