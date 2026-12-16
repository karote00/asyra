import production from './vite.build.config'
import { defineConfig } from 'vite'
import { resolveAppEnvironment } from './app-environment.mjs'

export default defineConfig(({ command }) => {
  // Static builds have no server origin; dev and preview still require one.
  const environment = command === 'serve' ? resolveAppEnvironment() : undefined
  const server = environment
    ? { host: environment.host, port: environment.port, strictPort: true }
    : undefined

  return {
    ...production,
    server,
    preview: server
  }
})
