import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

beforeEach(() => {
  vi.stubEnv('E2E_WHITEBOARD_PORT', undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('owns and releases the CI browser server at the configured test address', async () => {
  vi.stubEnv('CI', 'true')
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
  vi.stubEnv('APP_URL', 'http://127.0.0.1:5298')
  const { default: browser } = await import('../../playwright.config')

  expect(browser.webServer).toBeUndefined()
  expect(browser.use?.baseURL).toBe('http://127.0.0.1:5298/')
})

it('owns an isolated server for local validation without relying on a review session', async () => {
  const { scripts } = JSON.parse(
    readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
  )
  const address = scripts['test:e2e:ci'].match(/^APP_URL=([^ ]+) /)?.[1]

  expect(address).toBe('http://127.0.0.1:5298')
  vi.stubEnv('CI', '')
  vi.stubEnv('CI_SCOPE_REPOSITORY', 'local')
  vi.stubEnv('APP_URL', address)
  const { default: browser } = await import('../../playwright.config')

  expect(browser.use?.baseURL).toBe(address + '/')
  expect(browser.webServer).toMatchObject({
    command: 'yarn dev',
    url: address + '/',
    reuseExistingServer: false,
    env: { APP_URL: address + '/' }
  })
  expect(browser.forbidOnly).toBe(true)
})

it('uses the isolated port for both navigation and the owned server', async () => {
  vi.stubEnv('CI_SCOPE_REPOSITORY', 'local')
  vi.stubEnv('APP_URL', 'http://127.0.0.1:5198')
  vi.stubEnv('E2E_WHITEBOARD_PORT', '5298')
  const { default: browser } = await import('../../playwright.config')

  expect(browser.use?.baseURL).toBe('http://127.0.0.1:5298/')
  expect(browser.webServer).toMatchObject({
    url: 'http://127.0.0.1:5298/',
    reuseExistingServer: false,
    env: { APP_URL: 'http://127.0.0.1:5298/' }
  })
})
