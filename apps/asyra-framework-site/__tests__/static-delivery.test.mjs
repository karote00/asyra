import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { fileURLToPath, URL } from 'node:url'
import sharp from 'sharp'
import { blogArticles } from '../lib/blog-entry.mjs'
import { publicPageHref } from '../lib/content.mjs'
import { isProductionSite } from '../lib/site-environment.mjs'
import {
  blogDocumentHeaders,
  siteSecurityHeaders
} from '../lib/site-security-headers.mjs'
import { isIndexingAuthorized, resolveSiteOrigin } from '../lib/site-origin.ts'

import { verifyBlogDiscovery } from './blog-discovery.mjs'

const artifactTest =
  process.env.STATIC_EXPORT_TEST_ENABLED === '1' ? test : test.skip

artifactTest(
  'Blog discovery is complete and consistent across public formats',
  verifyBlogDiscovery
)

for (const { route, artwork, playground } of blogArticles) {
  const article = path.basename(route)

  artifactTest(
    `${article} stays within the social preview budget`,
    async () => {
      const file = path.resolve(
        import.meta.dirname,
        '../out/blog',
        article + '.html'
      )
      const { byteLength } = await readFile(file)

      // Keep half of LinkedIn's 3 MiB HTML limit available for future changes.
      assert.ok(
        byteLength <= 1.5 * 1024 * 1024,
        `${article} uses ${byteLength} bytes`
      )
    }
  )

  artifactTest(
    `${article} shares the ${artwork} image only in metadata and preserves the article`,
    async () => {
      const root = path.resolve(import.meta.dirname, '../out')
      const file = `blog/${article}.html`
      const source = await readFile(
        path.resolve(root, '../public', file),
        'utf8'
      )
      const html = await readFile(path.join(root, file), 'utf8')
      const head = html.slice(0, html.indexOf('</head>'))
      const tags = [
        ...head.matchAll(/<meta (property|name)="([^"]+)" content="([^"]*)">/gu)
      ]

      const meta = (key) => {
        const matches = tags.filter(([, , name]) => name === key)

        assert.equal(matches.length, 1, `Expected one ${key} in ${article}`)
        assert.equal(matches[0][1], key.startsWith('og:') ? 'property' : 'name')

        return matches[0][3]
      }

      const origin = resolveSiteOrigin()
      const image = `/illustrations/blog/${artwork}.jpg`

      assert.equal(meta('og:image'), origin + image)
      assert.equal(meta('twitter:image'), origin + image)
      assert.equal(meta('twitter:card'), 'summary_large_image')
      assert.equal(meta('og:type'), 'article')
      assert.equal(meta('og:url'), `${origin}/blog/${article}`)
      assert.deepEqual(
        [...head.matchAll(/<link rel="canonical" href="([^"]+)"/gu)].map(
          ([, url]) => url
        ),
        [meta('og:url')]
      )
      assert.ok(meta('description').trim())
      assert.ok(meta('og:image:alt'))
      assert.equal(meta('twitter:image:alt'), meta('og:image:alt'))
      for (const prefix of ['og', 'twitter']) {
        assert.equal(
          meta(`${prefix}:title`),
          head.match(/<title>([^<]+)<\/title>/u)[1]
        )
        assert.equal(meta(`${prefix}:description`), meta('description'))
      }

      const bytes = await readFile(path.join(root, image))
      const { format, width, height } = await sharp(bytes).metadata()

      assert.ok(bytes.byteLength < 400_000)
      assert.deepEqual([format, width, height], ['jpeg', 1200, 630])
      assert.equal(meta('og:image:type'), `image/${format}`)
      assert.equal(meta('og:image:width'), String(width))
      assert.equal(meta('og:image:height'), String(height))
      if (!playground) {
        assert.equal(
          html.slice(head.length),
          source.slice(source.indexOf('</head>'))
        )
        assert.doesNotMatch(
          html.replace(
            /<script type="application\/ld\+json">[^<]*<\/script>/gu,
            ''
          ),
          /<script|<iframe|playground-data/iu
        )

        return
      }

      assert.match(head, /connect-src blob: 'self';/u)
      const marker = '<script type="application/json" id="playground-data">'
      const [body, embedded] = source
        .slice(source.indexOf('</head>'))
        .split(marker)
      const [json, runtime] = embedded.split('</script><script>')
      const script = runtime.slice(0, runtime.indexOf('</script>'))
      const hash = createHash('sha256').update(json).digest()
      const payload = `playground-${hash.toString('hex')}.json`

      assert.ok(html.slice(head.length).startsWith(body + marker + '</script>'))
      assert.ok(html.includes(script) && script.includes('connect-src blob:;'))
      assert.ok(html.includes('/blog/' + payload))
      assert.ok(html.includes('sha256-' + hash.toString('base64')))
      const bytesOnDisk = await readFile(
        path.join(root, 'blog', payload),
        'utf8'
      )

      assert.ok(
        bytesOnDisk === json,
        'Exported data must match the offline release'
      )
    }
  )
}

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
      ...blogArticles.map(({ route }) => route),
      ...manifest.pages.map(({ id }) => publicPageHref(id))
    ]

    assert.ok(urls.includes(origin + '/docs/updates/'))
    assert.ok(!urls.some((url) => url.endsWith('/index')))
    assert.deepEqual(
      [...urls].sort(),
      [
        ...new Set(expectedRoutes.map((route) => new URL(route, origin).href))
      ].sort()
    )
    for (const url of urls) {
      assert.ok(url.startsWith(`${origin}/`))
      const route = url.slice(origin.length)
      const file =
        route.slice(1) + (route.endsWith('/') ? 'index.html' : '.html')

      const page = await readFile(path.join(root, file), 'utf8')

      assert.ok(page.includes('<html'))
      const canonical = page.match(/<link rel="canonical" href="([^"]+)"/u)?.[1]

      assert.equal(new URL(canonical).href, url, `Canonical URL for ${route}`)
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

    assert.match(redirects, /^\/blog \/blog\/Asyra 302$/m)
    assert.match(redirects, /^\/blog\/ \/blog\/Asyra 302$/m)
    const { checksums } = JSON.parse(
      await readFile(path.join(directory, 'Asyra-Examples-v18.json'), 'utf8')
    )
    const release = JSON.parse(
      await readFile(
        path.resolve(root, '../public/blog/Asyra-Examples-v18.json'),
        'utf8'
      )
    )

    for (const [file, hash] of Object.entries(release.checksums)) {
      const source = await readFile(path.resolve(root, '../public/blog', file))

      assert.equal(
        createHash('sha256').update(source).digest('hex'),
        hash,
        file
      )
      if (!file.endsWith('.html') || file === 'Three-Shapes-SDK.html') {
        assert.equal(checksums[file], hash, file)
      }
    }

    assert.equal(
      Object.keys(checksums).filter((file) => file.startsWith('playground-'))
        .length,
      blogArticles.filter((article) => article.playground).length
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
