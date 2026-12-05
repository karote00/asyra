import { defineConfig } from 'vite'
import { resolveAppEnvironment } from './app-environment'
export default defineConfig(({ command }) => {
  const env = command === 'serve' ? resolveAppEnvironment() : undefined

  return {
    base: './',
    server: env
      ? { host: env.host, port: env.port, strictPort: true }
      : undefined,
    build: { target: 'es2022' }
  }
})
