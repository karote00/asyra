// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import config from '../../../vite.config'

afterEach(() => vi.unstubAllEnvs())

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
