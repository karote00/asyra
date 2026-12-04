import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { verifyAutosavedRectangle } from './__tests__/autosaved-rectangle.mjs'

const [product, canvasArchive, designArchive] = process.argv.slice(2)

assert.ok(
  product && canvasArchive && designArchive,
  'Usage: node fixtures/canvas/verify-react-product.mjs <built-vite-product> <canvas.tgz> <design.tgz>'
)
const root = path.resolve(product)
const manifest = JSON.parse(
  await readFile(path.join(root, 'package.json'), 'utf8')
)
const lock = JSON.parse(
  await readFile(path.join(root, 'package-lock.json'), 'utf8')
)

assert.deepEqual(
  Object.keys(manifest.dependencies).filter((name) =>
    name.startsWith('@asyra/')
  ),
  ['@asyra/design'],
  'The trial product should depend directly on Design'
)
for (const [name, archive] of [
  ['@asyra/sdk-components', canvasArchive],
  ['@asyra/design', designArchive]
]) {
  const digest = createHash('sha512')
    .update(await readFile(archive))
    .digest('base64')

  assert.equal(
    lock.packages['node_modules/' + name]?.integrity,
    'sha512-' + digest,
    name
  )
}

const server = await preview({
  root,
  configFile: false,
  preview: { host: '127.0.0.1', port: 0 }
})

try {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--enable-unsafe-swiftshader']
  })

  try {
    const page = await browser.newPage({
      viewport: { width: 1120, height: 800 }
    })

    await page.goto(server.resolvedUrls.local[0])
    const restored = await verifyAutosavedRectangle(page)

    process.stdout.write(JSON.stringify(restored) + '\n')
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
