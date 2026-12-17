import production from './vite.build.config'
import { defineConfig } from 'vite'
import { resolveAppEnvironment } from './app-environment'
export default defineConfig(({ command }) => {
  const env = command === 'serve' ? resolveAppEnvironment() : undefined

  return {
    ...production,
    server: env
      ? { host: env.host, port: env.port, strictPort: true }
      : undefined
  }
})
