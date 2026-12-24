import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('owns and releases the CI browser server at the configured test address', async () => {
  vi.stubEnv('CI', 'true')
  vi.stubEnv('CI_SCOPE_REPOSITORY', 'owner/repo')
  vi.stubEnv('E2E_WHITEBOARD_URL', 'http://127.0.0.1:5398')
  vi.stubEnv('APP_URL', 'http://127.0.0.1:5298')
  const { default: browser } = await import('../../playwright.config')

  expect(browser.use?.baseURL).toBe('http://127.0.0.1:5298/')
  expect(browser.webServer).toMatchObject({
    command: 'yarn dev',
    url: 'http://127.0.0.1:5298/',
    reuseExistingServer: false,
    env: { APP_URL: 'http://127.0.0.1:5298/' }
  })
})

it('leaves the existing review server under local developer control', async () => {
  vi.stubEnv('CI', '')
  vi.stubEnv('CI_SCOPE_REPOSITORY', '')
  vi.stubEnv('E2E_WHITEBOARD_URL', 'http://127.0.0.1:5398')
  vi.stubEnv('APP_URL', 'http://127.0.0.1:5298')
  const { default: browser } = await import('../../playwright.config')

  expect(browser.webServer).toBeUndefined()
  expect(browser.use?.baseURL).toBe('http://127.0.0.1:5298/')
})

it.each([
  [undefined, 'http://127.0.0.1:5198/'],
  ['http://127.0.0.1:5298', 'http://127.0.0.1:5298/']
])(
  'owns the local validation server with E2E_WHITEBOARD_URL set to %s',
  async (override, url) => {
    vi.stubEnv('CI', '')
    vi.stubEnv('CI_SCOPE_REPOSITORY', 'local')
    vi.stubEnv('APP_URL', 'http://127.0.0.1:5198')
    vi.stubEnv('E2E_WHITEBOARD_URL', override)
    const { default: browser } = await import('../../playwright.config')

    expect(browser.use?.baseURL).toBe(url)
    expect(browser.webServer).toMatchObject({
      command: 'yarn dev',
      url,
      reuseExistingServer: false,
      env: { APP_URL: url }
    })
    expect(browser.forbidOnly).toBe(true)
  }
)
