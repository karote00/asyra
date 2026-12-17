import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import sharp from 'sharp'

const siteRoot = path.resolve(import.meta.dirname, '..')
const imagePath = '/brand/asyra-foundation-green-v1.jpg'

test('social previews publish the approved green infrastructure artwork', async () => {
  const published = await readFile(path.join(siteRoot, 'public', imagePath))
  const metadata = await sharp(published).metadata()

  assert.equal(metadata.format, 'jpeg')
  assert.equal(metadata.width, 1733)
  assert.equal(metadata.height, 907)
  assert.ok(published.byteLength < 400_000)
})

test('root metadata includes large Open Graph and Twitter preview images', async () => {
  const layout = await readFile(path.join(siteRoot, 'app/layout.tsx'), 'utf8')

  assert.ok(layout.includes(imagePath))
  assert.match(layout, /openGraph:\s*\{\s*images: \[socialImage\]/u)
  assert.match(layout, /twitter:\s*\{\s*images: \[socialImage\]/u)
  assert.match(layout, /card: 'summary_large_image'/u)
  assert.match(layout, /width: 1733/u)
  assert.match(layout, /height: 907/u)
  assert.match(layout, /type: 'image\/jpeg'/u)
})
