import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { fileURLToPath, URL } from 'node:url'
import { isProductionSite } from '../lib/site-environment.mjs'
import {
  blogDocumentHeaders,
  siteSecurityHeaders
} from '../lib/site-security-headers.mjs'
import { isIndexingAuthorized, resolveSiteOrigin } from '../lib/site-origin.ts'

const artifactTest =
  process.env.STATIC_EXPORT_TEST_ENABLED === '1' ? test : test.skip

artifactTest(
  'the static production artifact retains identity, discovery, GA and shared security headers',
  async () => {
    const root = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../out'
    )
    const origin = resolveSiteOrigin()
    const html = await readFile(path.join(root, 'index.html'), 'utf8')

    assert.ok(html.includes(`${origin}/brand/asyra-foundation-green-v1.jpg`))
    assert.ok(
      html.includes(`href="${origin}"`) || html.includes(`href="${origin}/"`)
    )
    if (process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID && isProductionSite()) {
      assert.ok(html.includes(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID))
    }

    const sitemap = await readFile(path.join(root, 'sitemap.xml'), 'utf8')
    const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
      (match) => match[1]
    )
    const manifest = JSON.parse(
      await readFile(
        path.resolve(root, '../../../docs/public/content-manifest.json'),
        'utf8'
      )
    )
    const expectedRoutes = [
      '/',
      '/atlas',
      '/engineering/ci',
      '/asyra-design',
      '/releases',
      '/roadmap',
      '/blog/How-Much-Asyra',
      ...manifest.pages.map((page) =>
        page.id === 'overview' ? '/docs' : `/docs/${page.id}`
      )
    ]

    assert.deepEqual(
      [...urls].sort(),
      [
        ...new Set(expectedRoutes.map((route) => new URL(route, origin).href))
      ].sort()
    )
    for (const url of urls) {
      assert.ok(url.startsWith(`${origin}/`))
      const route = url.slice(origin.length)
      const file = route === '/' ? 'index.html' : `${route.slice(1)}.html`

      const page = await readFile(path.join(root, file), 'utf8')

      assert.ok(page.includes('<html'))
      const canonical = page.match(/<link rel="canonical" href="([^"]+)"/u)?.[1]

      if (route === '/blog/How-Much-Asyra') {
        assert.equal(canonical, route)
      } else {
        assert.equal(new URL(canonical).href, url, `Canonical URL for ${route}`)
      }
    }

    const robots = await readFile(path.join(root, 'robots.txt'), 'utf8')

    assert.ok(robots.includes(`Sitemap: ${origin}/sitemap.xml`))
    assert.match(
      robots,
      isIndexingAuthorized() ? /^Allow: \/$/mu : /^Disallow: \/$/mu
    )
    const headers = await readFile(path.join(root, '_headers'), 'utf8')

    for (const { key, value } of siteSecurityHeaders({
      ...process.env,
      NODE_ENV: 'production'
    })) {
      assert.ok(headers.includes(`  ${key}: ${value}\n`))
    }

    for (const route of ['/docs', '/docs/*']) {
      assert.ok(
        headers.includes(
          `${route}\n  Cache-Control: public, max-age=0, must-revalidate, no-transform\n`
        ),
        `Cloudflare must preserve command text on ${route}`
      )
    }

    assert.match(
      headers,
      /\/_next\/static\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/u
    )
    assert.ok(
      (await readFile(path.join(root, '404.html'), 'utf8')).includes(
        'Nothing is built here.'
      )
    )
  }
)

artifactTest(
  'the blog export retains its downloads, checksums and document policies',
  async () => {
    const root = path.resolve(import.meta.dirname, '../out')
    const headers = await readFile(path.join(root, '_headers'), 'utf8')
    const directory = path.join(root, 'blog')

    await assert.rejects(readFile(path.join(root, 'blog.html')), {
      code: 'ENOENT'
    })
    await assert.rejects(readFile(path.join(directory, 'index.html')), {
      code: 'ENOENT'
    })
    const redirects = await readFile(path.join(root, '_redirects'), 'utf8')

    assert.match(redirects, /^\/blog \/blog\/How-Much-Asyra 302$/m)
    assert.match(redirects, /^\/blog\/ \/blog\/How-Much-Asyra 302$/m)
    const { checksums } = JSON.parse(
      await readFile(path.join(directory, 'Asyra-Examples-v18.json'), 'utf8')
    )

    for (const { source, headers: overrides } of blogDocumentHeaders()) {
      const filename =
        source.slice('/blog/'.length).replace(/\.html$/u, '') + '.html'

      assert.ok(checksums[filename], filename)
      const rules = [
        source,
        '  ! Content-Security-Policy',
        ...overrides.map(({ key, value }) => '  ' + key + ': ' + value)
      ].join('\n')

      assert.ok(headers.includes('\n' + rules + '\n'), source)
    }

    for (const [file, hash] of Object.entries(checksums)) {
      assert.equal(path.basename(file), file)
      const data = await readFile(path.join(directory, file))

      assert.equal(createHash('sha256').update(data).digest('hex'), hash, file)
    }
  }
)
