import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import process from 'node:process'

export function resolveAppEnvironment() {
  const path = fileURLToPath(new URL('./.env', import.meta.url))
  const source = existsSync(path) ? readFileSync(path, 'utf8') : ''
  const configured =
    process.env.APP_URL ?? source.match(/^APP_URL\s*=\s*(.+)$/m)?.[1]?.trim()

  if (!configured) {
    throw new Error('Set APP_URL in apps/asyra-bim/.env')
  }

  const url = new URL(configured)

  if (
    url.protocol !== 'http:' ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error('APP_URL must be a local HTTP origin')
  }

  return { url: url.origin, host: url.hostname, port: Number(url.port || 80) }
}
