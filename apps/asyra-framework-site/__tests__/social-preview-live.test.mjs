import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import process from 'node:process'

/* global fetch, URL */

const siteRoot = path.resolve(import.meta.dirname, '..')
const imagePath = '/brand/asyra-foundation-green-v1.jpg'

const liveTest = process.env.SITE_URL ? test : test.skip

liveTest(
  'built HTML exposes a fetchable JPEG preview to LinkedInBot',
  async () => {
    const response = await fetch(process.env.SITE_URL, {
      headers: { 'User-Agent': 'LinkedInBot/1.0' }
    })

    assert.equal(response.status, 200)
    const html = await response.text()
    const head = html.match(/<head>([\s\S]*?)<\/head>/u)?.[1]

    assert.ok(head, 'metadata must be available without executing JavaScript')

    const meta = (key) =>
      [...head.matchAll(/<meta\s+[^>]*>/gu)]
        .find(
          ([tag]) =>
            tag.includes(`property="${key}"`) || tag.includes(`name="${key}"`)
        )?.[0]
        .match(/content="([^"]*)"/u)?.[1]

    const imageUrl = new URL(meta('og:image'))

    assert.equal(imageUrl.protocol, 'https:')
    assert.equal(imageUrl.pathname, imagePath)
    assert.equal(meta('og:image:width'), '1733')
    assert.equal(meta('og:image:height'), '907')
    assert.equal(meta('og:image:type'), 'image/jpeg')
    assert.ok(meta('og:image:alt'))
    assert.equal(meta('twitter:image'), imageUrl.href)
    assert.equal(meta('twitter:card'), 'summary_large_image')
    const imageResponse = await fetch(
      new URL(imageUrl.pathname, process.env.SITE_URL)
    )

    assert.equal(imageResponse.status, 200)
    assert.match(imageResponse.headers.get('content-type'), /image\/jpeg/u)
    assert.deepEqual(
      Buffer.from(await imageResponse.arrayBuffer()),
      await readFile(path.join(siteRoot, 'public', imagePath))
    )
  }
)
