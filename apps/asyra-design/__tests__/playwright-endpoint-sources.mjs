import { readFile } from 'node:fs/promises'
import { URL } from 'node:url'

const configURL = new URL(
  '../playwright.endpoint-performance.config.ts',
  import.meta.url
)
const specURL = new URL(
  '../e2e/crdt-endpoint-performance.spec.ts',
  import.meta.url
)
const guardURL = new URL(
  '../e2e/performance-resource-guard.mjs',
  import.meta.url
)
const actionBatchInterceptorURL = new URL(
  '../e2e/action-batch-interceptor.ts',
  import.meta.url
)
const [
  configSource,
  guardSource,
  specSource,
  actionBatchInterceptorSource,
  manifestSource
] = await Promise.all([
  readFile(configURL, 'utf8'),
  readFile(guardURL, 'utf8'),
  readFile(specURL, 'utf8'),
  readFile(actionBatchInterceptorURL, 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8')
])
const manifest = JSON.parse(manifestSource)
const highDetailSource = specSource.slice(
  specSource.indexOf("test('creation-only high-detail endpoint proof'")
)

export {
  configSource,
  guardSource,
  specSource,
  highDetailSource,
  actionBatchInterceptorSource,
  manifest
}
