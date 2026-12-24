import assert from 'node:assert/strict'
import test from 'node:test'
import { URL } from 'node:url'
import { loadVerifiedPublicContent } from '../lib/content.mjs'
import { checkProduction } from '../scripts/production-smoke.mjs'

async function exercise(mutate) {
  const { pages } = await loadVerifiedPublicContent()
  const origin = 'https://site.example'
  const routes = new Map([
    [
      '/',
      'An idea worth building. Change the rule. Keep the work. Choose your starting point.'
    ],
    ['/blog/How-Much-Asyra', 'How much Asyra do you need?'],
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

  const request = async (input) => {
    const url = new URL(input)

    assert.equal(url.origin, origin)
    visited.add(url.pathname)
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

  const result = await checkProduction(origin, request)

  for (const route of routes.keys()) {
    assert.ok(visited.has(route), 'Unverified route: ' + route)
  }

  return result
}

test('production smoke follows the current content inventory instead of a frozen page count', async () => {
  assert.match(await exercise(), /Production smoke passed: \d+ public pages/u)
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
