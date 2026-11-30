import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'

export const APP_ROOT = fileURLToPath(new URL('.', import.meta.url))

export function appEnvironment(mode = 'development') {
  const value = process.env.APP_URL ?? loadEnv(mode, APP_ROOT, '').APP_URL

  if (!value) {
    throw new Error(
      'Missing APP_URL. Copy apps/asyra-whiteboard/.env.example to .env and set APP_URL.'
    )
  }

  let url: URL

  try {
    url = new URL(value)
  } catch {
    throw new Error(
      'Invalid APP_URL. Use an address such as http://127.0.0.1:5198.'
    )
  }

  if (
    url.protocol !== 'http:' ||
    !url.port ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error(
      'APP_URL must be an http URL with an explicit port and no path, query or credentials.'
    )
  }

  return { root: APP_ROOT, url }
}
