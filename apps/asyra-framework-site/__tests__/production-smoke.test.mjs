import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { URL } from 'node:url'
import { blogArticles } from '../lib/blog-entry.mjs'
import { loadVerifiedPublicContent } from '../lib/content.mjs'
import { checkProduction } from '../scripts/production-smoke.mjs'

async function exercise(mutate, deployment, intercept) {
  const { pages } = await loadVerifiedPublicContent()
  const origin = 'https://site.example'
  const routes = new Map([
    [
      '/',
      'An idea worth building. Change the rule. Keep the work. Choose your starting point.'
    ],
    ...blogArticles.map(({ route, title }) => [route, title]),
    ['/atlas', 'Don’t take the architecture on faith. Run it.'],
    ['/engineering/ci', 'CI Atlas'],
    ['/docs', 'Asyra Framework'],
    ['/asyra-design', 'A complete design tool. Built with Asyra.'],
    ['/releases', 'Know exactly what your product composes.'],
    ['/roadmap', 'Build from today’s contracts. See tomorrow clearly.'],
    ...pages.map(({ href, title }) => [href, title])
  ])
  const urls = [...routes.keys()].map((route) => origin + route)

  mutate?.({ urls, routes, origin })
  const visited = new Set()

  const request = async (input, options) => {
    const url = new URL(input)

    assert.equal(url.origin, origin)
    visited.add(url.pathname)
    const response = intercept?.(url.pathname, options)

    if (response) {
      return response
    }

    let body = routes.get(url.pathname)
    let status = 200
    let type = 'text/html'
    const article = blogArticles.find(({ route }) => url.pathname === route)

    if (article) {
      const data = {
        '@type': 'BlogPosting',
        url: url.href,
        headline: article.title,
        description: 'Article summary'
      }

      body += `<script type="application/ld+json">${JSON.stringify(data)}</script>`
    }

    if (url.pathname === '/blog/rss.xml') {
      body =
        '<rss><channel>' +
        blogArticles
          .map(({ route }) => `<item><link>${origin}${route}</link></item>`)
          .join('') +
        '</channel></rss>'
      type = 'application/rss+xml'
    }

    if (url.pathname.endsWith('.md') && url.pathname.startsWith('/blog/')) {
      const page = blogArticles.find(
        ({ route }) => route + '.md' === url.pathname
      )

      body = `# ${page.title}\n\nBy Author - [Original article](${origin}${page.route})\n\nArticle text`
      type = 'text/markdown'
    }

    if (url.pathname === '/robots.txt') {
      body = 'Allow: /'
    }

    if (url.pathname === '/sitemap.xml') {
      body =
        '<urlset>' +
        urls.map((url) => '<url><loc>' + url + '</loc></url>').join('') +
        '</urlset>'
    }

    if (url.pathname === '/llms.txt') {
      body =
        '# Asyra Framework\nPublic, source-mapped documentation\n' +
        blogArticles.map(({ route }) => origin + route + '.md').join('\n')
    }

    if (url.pathname === '/launch-missing-route') {
      status = 404
      body = 'Nothing is built here.'
    }

    assert.ok(body, 'Unexpected request: ' + url)

    return {
      status,
      url: url.href,
      headers: { get: (key) => (key === 'content-type' ? type : 'present') },

      text: async () => body
    }
  }

  const result = await checkProduction(origin, request, deployment)

  for (const route of routes.keys()) {
    assert.ok(visited.has(route), 'Unverified route: ' + route)
  }

  return result
}

test('production smoke follows the current content inventory instead of a frozen page count', async () => {
  assert.match(await exercise(), /Production smoke passed: \d+ public pages/u)
})

test('production rejects a sitemap route that only succeeds after a redirect', async () => {
  await assert.rejects(
    exercise(undefined, undefined, (route, options) => {
      if (
        route === '/docs/learn/canonical-state' &&
        options?.redirect === 'manual'
      ) {
        return { status: 308 }
      }
    }),
    /\/docs\/learn\/canonical-state/u
  )
})

test('production smoke verifies the complete introductory Playground article', async () => {
  const article = readFileSync(
    new URL('../public/blog/How-Much-Asyra.html', import.meta.url),
    'utf8'
  )

  await exercise(({ routes }) => routes.set('/blog/How-Much-Asyra', article))
  await assert.rejects(
    exercise(({ routes }) =>
      routes.set(
        '/blog/How-Much-Asyra',
        '<SCRIPT type="module">\nconst title = "How much Asyra do you need?"\n</SCRIPT>'
      )
    ),
    /\/blog\/How-Much-Asyra/
  )
})

test('production rejects missing text editions, bot challenges and incomplete discovery', async () => {
  for (const route of [
    '/blog/Asyra.md',
    '/blog/rss.xml',
    '/llms.txt',
    '/blog/Asyra'
  ]) {
    await assert.rejects(
      exercise(undefined, undefined, (path) =>
        path === route
          ? {
              status: 200,
              headers: { get: () => 'text/html' },

              text: async () =>
                '# Asyra Framework\nPublic, source-mapped documentation\nAsyra'
            }
          : undefined
      ),
      /blog|discovery/i
    )
  }
})

const sourceSha = 'a'.repeat(40)

const marker = (sha = sourceSha) => ({
  status: 200,

  json: async () => ({ sourceSha: sha })
})

test('website deployment waits for the revision, then retries a stale sitemap without skipping any page', async () => {
  const pauses = []
  const visits = []

  await exercise(
    undefined,
    {
      sourceSha,

      wait: (ms) => pauses.push(ms)
    },
    (route, options) => {
      assert.equal(options.cache, 'no-store')
      assert.ok(options.signal)
      visits.push(route)
      if (route === '/deployment-version.json') {
        return visits.length === 1 ? marker('b'.repeat(40)) : marker()
      }

      if (route === '/sitemap.xml' && pauses.length === 1) {
        return {
          status: 200,

          text: async () =>
            '<urlset><url><loc>https://site.example/</loc></url></urlset>'
        }
      }
    }
  )
  assert.equal(pauses.length, 2)
  assert.deepEqual(visits.slice(0, 3), [
    '/deployment-version.json',
    '/deployment-version.json',
    '/'
  ])
  assert.equal(visits.filter((route) => route === '/sitemap.xml').length, 2)
  assert.equal(visits.filter((route) => route === '/docs').length, 1)
  assert.equal(visits.at(-1), '/deployment-version.json')
})

test('a persistent sitemap mismatch exhausts a bounded verification budget', async () => {
  let pauses = 0

  await assert.rejects(
    exercise(
      ({ urls }) => urls.pop(),
      {
        sourceSha,

        wait: () => assert.ok(++pauses <= 6)
      },
      (route) => (route === '/deployment-version.json' ? marker() : undefined)
    ),
    /Sitemap differs/
  )
  assert.equal(pauses, 6)
})

test('deployment retries temporary reads but does not retry permission failures', async () => {
  const pauses = []
  const deployment = {
    sourceSha,

    wait: (ms) => pauses.push(ms)
  }

  await exercise(undefined, deployment, (route) => {
    if (route === '/deployment-version.json') {
      if (pauses.length === 0) {
        return { status: 404 }
      }

      if (pauses.length === 1) {
        return { status: 503 }
      }

      if (pauses.length === 2) {
        throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } })
      }

      return marker()
    }

    if (route === '/sitemap.xml' && pauses.length === 3) {
      return { status: 429 }
    }
  })
  assert.deepEqual(pauses, [2000, 4000, 8000, 16000])
  await assert.rejects(
    exercise(undefined, deployment, () => ({ status: 403 })),
    /Cannot read deployment marker/
  )
  assert.equal(pauses.length, 4)
})

test('verification rejects changed final revisions and permanent content defects', async () => {
  const deployment = {
    sourceSha,

    wait: () => assert.fail('Unexpected retry')
  }
  let markers = 0

  await assert.rejects(
    exercise(undefined, deployment, (route) => {
      if (route === '/deployment-version.json') {
        return marker(++markers === 1 ? sourceSha : 'c'.repeat(40))
      }
    }),
    /changed during verification/
  )
  await assert.rejects(
    exercise(
      ({ routes }) => routes.set('/docs', 'Wrong content'),
      deployment,
      (route) => (route === '/deployment-version.json' ? marker() : undefined)
    ),
    /\/docs/
  )
  await assert.rejects(exercise(undefined, {}), /SOURCE_SHA/)
})

test('production smoke rejects missing, duplicate, unexpected and wrong-origin sitemap entries', async () => {
  for (const mutation of [
    ({ urls }) => urls.pop(),
    ({ urls }) => {
      urls[urls.length - 1] = urls[0]
    },
    ({ urls, origin }) => {
      urls[urls.length - 1] = origin + '/unexpected'
    },
    ({ urls }) => {
      urls[urls.length - 1] = 'https://retired.example/docs'
    }
  ]) {
    await assert.rejects(exercise(mutation), /Sitemap differs/)
  }
})

test('production smoke rejects obfuscated command text even when scripts contain the original', async () => {
  await assert.rejects(
    exercise(({ routes }) =>
      routes.set(
        '/docs',
        routes.get('/docs') +
          '<pre><code>npx <span><a data-cfemail="1234">[email protected]</a></span> install</code></pre>' +
          '<script>npx openskills@1.5.0 install</script>'
      )
    ),
    /Obfuscated code on \/docs/u
  )
})
