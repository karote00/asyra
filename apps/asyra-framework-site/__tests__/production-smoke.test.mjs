import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { URL } from 'node:url'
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
    ['/blog/Asyra', 'Asyra'],
    ['/blog/How-Much-Asyra', 'How much Asyra do you need?'],
    ['/blog/Q031', 'Who gets the drag?'],
    [
      '/blog/Move-in-Parallel',
      'Why should I wait for you to finish your feature before I can start mine?'
    ],
    ['/blog/Input-Bindings', 'Can I change Undo halfway through an edit?'],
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
      body = '# Asyra Framework\nPublic, source-mapped documentation'
    }

    if (url.pathname === '/launch-missing-route') {
      status = 404
      body = 'Nothing is built here.'
    }

    assert.ok(body, 'Unexpected request: ' + url)

    return {
      status,
      url: url.href,
      headers: { get: () => 'present' },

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
