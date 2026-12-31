/* global URL, fetch, AbortSignal */

import assert from 'node:assert/strict'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { loadVerifiedPublicContent } from '../lib/content.mjs'
import { blogArticles, blogFeed } from '../lib/blog-entry.mjs'

class PendingDeployment extends Error {}

const retryDelays = [2000, 4000, 8000, 16000, 30000, 30000]

export async function checkProduction(suppliedUrl, request, deployment) {
  assert.ok(suppliedUrl, 'SITE_URL is required for production verification')
  const baseUrl = new URL(suppliedUrl)

  assert.equal(baseUrl.protocol, 'https:', 'Production SITE_URL must use HTTPS')
  assert.equal(baseUrl.pathname, '/', 'Production SITE_URL must be an origin')
  const origin = baseUrl.origin
  const { pages } = await loadVerifiedPublicContent()
  const routes = [
    ...blogArticles.map(({ route, title }) => [route, title]),
    ['/atlas', 'Don’t take the architecture on faith. Run it.'],
    ['/engineering/ci', 'CI Atlas'],
    ['/asyra-design', 'A complete design tool. Built with Asyra.'],
    ['/releases', 'Know exactly what your product composes.'],
    ['/roadmap', 'Build from today’s contracts. See tomorrow clearly.'],
    ...pages.map(({ href, title }) => [href, title])
  ]
  const expectedUrls = [
    origin + '/',
    ...routes.map(([route]) => new URL(route, origin).href)
  ].sort()

  if (!deployment) {
    return checkPages(origin, request, routes, expectedUrls)
  }

  const { sourceSha, wait = delay } = deployment

  assert.match(
    sourceSha ?? '',
    /^[a-f0-9]{40}$/,
    'Expected deployment SOURCE_SHA'
  )
  const deadline = AbortSignal.timeout(120000)

  const read = async (url, options) => {
    const response = await request(url, {
      ...options,
      cache: 'no-store',
      signal: AbortSignal.any([deadline, AbortSignal.timeout(15000)])
    })

    if (response.status === 429 || response.status >= 500) {
      await response.body?.cancel()
      throw new PendingDeployment(`HTTP ${response.status} at ${url.pathname}`)
    }

    return response
  }

  const revision = async () => {
    const response = await read(new URL('/deployment-version.json', origin), {
      redirect: 'error'
    })

    if (response.status === 404) {
      await response.body?.cancel()
      throw new PendingDeployment(
        'Public deployment marker is not available yet'
      )
    }

    assert.equal(response.status, 200, 'Cannot read deployment marker')

    return (await response.json()).sourceSha
  }

  for (let attempt = 0; ; attempt++) {
    try {
      if ((await revision()) !== sourceSha) {
        throw new PendingDeployment('Public revision does not match SOURCE_SHA')
      }

      const summary = await checkPages(origin, read, routes, expectedUrls)

      assert.equal(
        await revision(),
        sourceSha,
        'Public revision changed during verification'
      )

      return summary
    } catch (error) {
      const transient =
        error instanceof PendingDeployment ||
        error.name === 'TimeoutError' ||
        [
          'EAI_AGAIN',
          'ECONNRESET',
          'ETIMEDOUT',
          'UND_ERR_CONNECT_TIMEOUT',
          'UND_ERR_SOCKET'
        ].includes(error.cause?.code)
      const ms = retryDelays[attempt]

      if (!transient || !ms || deadline.aborted) {
        throw error
      }

      process.stderr.write(
        `Verification attempt ${attempt + 1}: ${error.message}. Retrying in ${ms / 1000}s.\n`
      )
      await wait(ms, undefined, { signal: deadline })
    }
  }
}

function checkBlogResponse(response, route, type) {
  assert.equal(response.status, 200, route)
  assert.equal(response.headers.get('content-type')?.split(';')[0], type, route)
  assert.doesNotMatch(
    response.headers.get('x-robots-tag') ?? '',
    /noindex|nosnippet|none/iu,
    route
  )
  assert.notEqual(response.headers.get('cf-mitigated'), 'challenge', route)
}

async function checkBlogEditions(origin, request, llms) {
  const response = await request(new URL(blogFeed, origin))

  checkBlogResponse(response, blogFeed, 'application/rss+xml')
  const feed = await response.text()
  const links = [...feed.matchAll(/<item>([\s\S]*?)<\/item>/gu)].map(
    ([, item]) => item.match(/<link>([^<]+)<\/link>/u)?.[1]
  )

  assert.equal(links.length, blogArticles.length, blogFeed)
  for (const { route, title } of blogArticles) {
    const url = origin + route
    const markdown = url + '.md'

    assert.ok(
      llms.includes(markdown),
      `Missing blog discovery entry for ${route}`
    )
    assert.ok(links.includes(url), `Missing blog feed entry for ${route}`)
    const textResponse = await request(new URL(markdown))

    checkBlogResponse(textResponse, markdown, 'text/markdown')
    const text = await textResponse.text()

    assert.ok(
      text.startsWith('# ' + title + '\n') && text.includes(url),
      markdown
    )
    assert.doesNotMatch(text, /<script|<iframe|playground-data/iu, markdown)
  }
}

async function checkPages(origin, request, routes, expectedUrls) {
  const response = await request(new URL('/', origin), { redirect: 'manual' })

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
  const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
    (match) => match[1]
  )

  assert.deepEqual(
    sitemapUrls.sort(),
    expectedUrls,
    new PendingDeployment(
      'Sitemap differs from the current public route inventory'
    )
  )

  for (const [route, copy] of routes) {
    const routeResponse = await request(new URL(route, origin), {
      redirect: 'manual'
    })

    assert.equal(routeResponse.status, 200, route)
    const source = await routeResponse.text()

    if (blogArticles.some((article) => article.route === route)) {
      checkBlogResponse(routeResponse, route, 'text/html')
      const data = source.match(
        /<script type="application\/ld\+json">([^<]+)<\/script>/u
      )

      assert.ok(data, `Missing blog metadata for ${route}`)
      const post = JSON.parse(data[1])

      assert.equal(post['@type'], 'BlogPosting', route)
      assert.equal(post.url, origin + route, route)
      assert.equal(post.headline, copy, route)
      assert.ok(post.description?.trim(), route)
    }

    // Match ASCII delimiters without Unicode backtracking over the Playground bundle.
    const html = source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')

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

  await checkBlogEditions(origin, request, llms)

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
  const deployment = process.argv.includes('--deployment')
    ? { sourceSha: process.env.SOURCE_SHA }
    : undefined

  process.stdout.write(
    await checkProduction(process.env.SITE_URL, fetch, deployment)
  )
}
