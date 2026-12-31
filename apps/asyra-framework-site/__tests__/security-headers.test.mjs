import assert from 'node:assert/strict'
import process from 'node:process'
import test from 'node:test'

const readPolicy = async (environment, gaEnvironment) => {
  const originalEnvironment = process.env.NODE_ENV
  const originalSiteEnvironment = process.env.SITE_ENV
  const originalGa = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID

  process.env.NODE_ENV = environment
  process.env.SITE_ENV = gaEnvironment ?? 'development'
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'G-TEST123456'

  try {
    const { default: config } = await import(
      `../next.config.ts?environment=${environment}&ga=${gaEnvironment}`
    )
    const routes = await config.headers()
    const policy = routes[0].headers.find(
      ({ key }) => key === 'Content-Security-Policy'
    )

    return policy.value
  } finally {
    if (originalEnvironment === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = originalEnvironment
    }

    if (originalSiteEnvironment === undefined) {
      delete process.env.SITE_ENV
    } else {
      process.env.SITE_ENV = originalSiteEnvironment
    }

    if (originalGa === undefined) {
      delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
    } else {
      process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = originalGa
    }
  }
}

test('development CSP supports React debugging without weakening production', async () => {
  const developmentPolicy = await readPolicy('development')
  const productionPolicy = await readPolicy('production')

  assert.match(developmentPolicy, /script-src[^;]*'unsafe-eval'/)
  assert.doesNotMatch(productionPolicy, /script-src[^;]*'unsafe-eval'/)
})

test('GA4 network sources are allowed only for configured production', async () => {
  const preview = await readPolicy('production', 'preview')
  const production = await readPolicy('production', 'production')

  assert.doesNotMatch(preview, /google/)
  assert.match(
    production,
    /script-src[^;]*https:\/\/www\.googletagmanager\.com/
  )
  assert.match(
    production,
    /connect-src[^;]*https:\/\/\*\.google-analytics\.com/
  )
  assert.match(
    production,
    /connect-src[^;]*https:\/\/\*\.analytics\.google\.com/
  )
  assert.match(production, /img-src[^;]*https:\/\/\*\.google-analytics\.com/)
  assert.doesNotMatch(production, /unsafe-eval|doubleclick|googlesyndication/)
})

test('only the two Pixi documents allow runtime compilation on their exact blog routes', async () => {
  const { blogDocumentHeaders } =
    await import('../lib/site-security-headers.mjs')
  const environment = {
    SITE_ENV: 'production',
    NEXT_PUBLIC_SITE_INDEXING: 'true'
  }
  const documents = blogDocumentHeaders(environment)
  const pixi = ['/blog/How-Much-Asyra', '/blog/Three-Shapes-SDK']
  const { blogArticles } = await import('../lib/blog-entry.mjs')
  const expected = [
    ...blogArticles.map(({ route }) => route),
    '/blog/Three-Shapes-SDK'
  ]

  assert.deepEqual(
    documents.map(({ source }) => source).sort(),
    expected.flatMap((source) => [source, source + '.html']).sort()
  )
  for (const { source, headers } of documents) {
    const page = source.replace(/\.html$/u, '')
    const policy = headers.find(
      ({ key }) => key === 'Content-Security-Policy'
    ).value

    assert.match(policy, /default-src 'none'/u)
    if (
      blogArticles.some(
        (article) => article.route === page && !article.playground
      )
    ) {
      assert.doesNotMatch(
        policy,
        /script-src|frame-src|worker-src|connect-src|blob:/u
      )
      assert.equal(
        headers.some(({ key }) => key === 'X-Robots-Tag'),
        false
      )
      continue
    }

    assert.equal(
      policy.match(/connect-src [^;]+/u)?.[0],
      page === '/blog/Three-Shapes-SDK'
        ? 'connect-src blob:'
        : "connect-src blob: 'self'"
    )
    assert.equal(policy.includes("'unsafe-eval'"), pixi.includes(page))
    assert.equal(
      policy.includes('sandbox allow-scripts'),
      page === '/blog/Three-Shapes-SDK'
    )
    assert.equal(
      headers.some(({ key }) => key === 'X-Robots-Tag'),
      page === '/blog/Three-Shapes-SDK'
    )
  }

  for (const { headers } of blogDocumentHeaders({ SITE_ENV: 'preview' })) {
    assert.ok(
      headers.some(
        ({ key, value }) =>
          key === 'X-Robots-Tag' && value === 'noindex, nofollow'
      )
    )
  }
})
