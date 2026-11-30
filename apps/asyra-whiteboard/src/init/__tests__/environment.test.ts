// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import config from '../../../vite.config'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('owns and releases the CI browser server at the configured test address', async () => {
  vi.stubEnv('CI', 'true')
  vi.stubEnv('APP_URL', 'http://127.0.0.1:5298')
  const { default: browser } = await import('../../../playwright.config')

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
  vi.stubEnv('APP_URL', 'http://127.0.0.1:5298')
  const { default: browser } = await import('../../../playwright.config')

  expect(browser.webServer).toBeUndefined()
  expect(browser.use?.baseURL).toBe('http://127.0.0.1:5298/')
})

it.each(['', 'not-a-url'])(
  'builds portable assets without a development server address (%s)',
  (value) => {
    vi.stubEnv('APP_URL', value)
    const result = config({ command: 'build', mode: 'production' })

    expect(result.base).toBe('./')
    expect(result.build?.outDir).toBe('dist/frontend')
    expect(result.server).toBeUndefined()
    expect(result.preview).toBeUndefined()
  }
)

it.each([
  'not-a-url',
  'https://localhost:5198',
  'http://localhost',
  'http://localhost:5198/path'
])('reports an actionable APP_URL configuration error for %s', (value) => {
  vi.stubEnv('APP_URL', value)
  expect(() => config({ command: 'serve', mode: 'development' })).toThrow(
    /APP_URL/
  )
})

it('uses an explicit valid APP_URL override for both development and preview', () => {
  vi.stubEnv('APP_URL', 'http://127.0.0.1:5298')
  const value = config({ command: 'serve', mode: 'development' })

  expect(value.server).toMatchObject({
    host: '127.0.0.1',
    port: 5298,
    strictPort: true
  })
  expect(value.preview).toMatchObject({
    host: '127.0.0.1',
    port: 5298,
    strictPort: true
  })
})
