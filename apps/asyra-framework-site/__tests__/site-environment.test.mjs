import assert from 'node:assert/strict'
import test from 'node:test'
import { isProductionSite } from '../lib/site-environment.mjs'
import { isIndexingAuthorized, resolveSiteOrigin } from '../lib/site-origin.ts'

test('production identity and indexing require an explicit environment for Cloudflare delivery', () => {
  const environment = {
    SITE_ENV: 'production',
    NEXT_PUBLIC_SITE_URL: 'https://asyra.dev',
    NEXT_PUBLIC_SITE_INDEXING: 'true'
  }

  assert.equal(isProductionSite({}), false)
  assert.equal(isIndexingAuthorized(environment), true)
  assert.equal(resolveSiteOrigin(environment), environment.NEXT_PUBLIC_SITE_URL)
  assert.equal(
    isIndexingAuthorized({ ...environment, SITE_ENV: 'preview' }),
    false
  )
  assert.equal(
    isIndexingAuthorized({
      ...environment,
      NEXT_PUBLIC_SITE_INDEXING: 'false'
    }),
    false
  )
  assert.throws(() =>
    resolveSiteOrigin({ NEXT_PUBLIC_SITE_URL: 'https://example.com/path' })
  )
  assert.equal(resolveSiteOrigin({}), 'https://asyra.dev')
})

test('development tooling does not cover the website during visual interaction', async () => {
  const { default: nextConfig } = await import('../next.config.ts')

  assert.equal(nextConfig.devIndicators, false)
})
