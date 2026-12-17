import assert from 'node:assert/strict'
import process from 'node:process'
import test from 'node:test'

test('hosted and loopback deployments have independent Playwright server policies', async () => {
  const previous = process.env.APP_URL

  try {
    process.env.APP_URL = 'https://example.com'
    const { default: hosted } =
      await import('../../playwright.config.ts?hosted')

    assert.equal(hosted.use?.baseURL, 'https://example.com')
    assert.equal(hosted.webServer, undefined)
    assert.equal(hosted.retries, 0)
    assert.equal(hosted.workers, 1)
    process.env.APP_URL = 'http://127.0.0.1:3020'
    const { default: local } = await import('../../playwright.config.ts?local')

    assert.equal(local.use?.baseURL, 'http://127.0.0.1:3020')
    assert.deepEqual(local.webServer, {
      command: 'yarn exec vite',
      url: 'http://127.0.0.1:3020',
      reuseExistingServer: true,
      timeout: 60_000
    })
  } finally {
    if (previous === undefined) {
      delete process.env.APP_URL
    } else {
      process.env.APP_URL = previous
    }
  }
})
