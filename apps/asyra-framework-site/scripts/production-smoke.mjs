/* global URL, fetch */

import assert from 'node:assert/strict'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { loadVerifiedPublicContent } from '../lib/content.mjs'
import { blogEntry } from '../lib/blog-entry.mjs'

export async function checkProduction(suppliedUrl, request) {
  assert.ok(suppliedUrl, 'SITE_URL is required for production verification')
  const baseUrl = new URL(suppliedUrl)

  assert.equal(baseUrl.protocol, 'https:', 'Production SITE_URL must use HTTPS')
  assert.equal(baseUrl.pathname, '/', 'Production SITE_URL must be an origin')
  const origin = baseUrl.origin
  const { pages } = await loadVerifiedPublicContent()

  const response = await request(new URL('/', origin), { redirect: 'follow' })

  assert.equal(response.status, 200)
  assert.equal(new URL(response.url).origin, origin)
  const body = await response.text()
  const bodyText = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

  assert.match(bodyText, /An idea worth building\./)
  assert.match(bodyText, /Change the rule\. Keep the work\./)
  assert.match(bodyText, /Choose your starting point\./)
  assert.doesNotMatch(
    bodyText,
    /2025|2026|MIT License|Open source|Asyra Systems?|Inc\.|Company/i
  )

  for (const header of [
    'content-security-policy',
    'permissions-policy',
    'referrer-policy',
    'strict-transport-security',
    'x-content-type-options',
    'x-frame-options'
  ]) {
    assert.ok(response.headers.get(header), `Missing ${header}`)
  }

  const robotsResponse = await request(new URL('/robots.txt', origin))

  assert.equal(robotsResponse.status, 200)
  assert.match(await robotsResponse.text(), /^Allow: \/$/m)

  const sitemapResponse = await request(new URL('/sitemap.xml', origin))

  assert.equal(sitemapResponse.status, 200)
  const sitemap = await sitemapResponse.text()
  const escapedOrigin = origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  assert.match(sitemap, new RegExp(`<loc>${escapedOrigin}/?</loc>`))
  const expectedUrls = [
    ...new Set(
      [
        '/',
        '/atlas',
        '/engineering/ci',
        '/docs',
        '/asyra-design',
        '/releases',
        '/roadmap',
        blogEntry,
        ...pages.map(({ href }) => href)
      ].map((route) => new URL(route, origin).href)
    )
  ]
  const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
    (match) => match[1]
  )

  assert.deepEqual(
    sitemapUrls.sort(),
    expectedUrls.sort(),
    'Sitemap differs from the current public route inventory'
  )

  for (const [route, copy] of [
    [blogEntry, 'How much Asyra do you need?'],
    ['/atlas', 'Don’t take the architecture on faith. Run it.'],
    ['/engineering/ci', 'CI Atlas'],
    ['/docs', 'Asyra Framework'],
    ['/asyra-design', 'A complete design tool. Built with Asyra.'],
    ['/releases', 'Know exactly what your product composes.'],
    ['/roadmap', 'Build from today’s contracts. See tomorrow clearly.'],
    ...pages.map(({ href, title }) => [href, title])
  ]) {
    const routeResponse = await request(new URL(route, origin))

    assert.equal(routeResponse.status, 200, route)
    const html = (await routeResponse.text()).replace(
      /<script\b[^>]*>[\s\S]*?<\/script>/giu,
      ''
    )

    for (const [code] of html.matchAll(/<code\b[^>]*>[\s\S]*?<\/code>/giu)) {
      assert.doesNotMatch(
        code,
        /<[^>]+(?:data-cfemail=|\/cdn-cgi\/l\/email-protection)/iu,
        `Obfuscated code on ${route}`
      )
    }

    const routeText = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

    assert.match(
      routeText,
      new RegExp(copy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
      route
    )
  }

  const llmsResponse = await request(new URL('/llms.txt', origin))

  assert.equal(llmsResponse.status, 200)
  const llms = await llmsResponse.text()

  assert.match(llms, /^# Asyra Framework/m)
  assert.match(llms, /Public, source-mapped documentation/)
  assert.doesNotMatch(llms, /docs\/ai\//)

  const missingResponse = await request(
    new URL('/launch-missing-route', origin)
  )

  assert.equal(missingResponse.status, 404)
  assert.match(await missingResponse.text(), /Nothing is built here\./)

  return `Production smoke passed: ${expectedUrls.length} public pages at ${origin}\n`
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.stdout.write(await checkProduction(process.env.SITE_URL, fetch))
}
