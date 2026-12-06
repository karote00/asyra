import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { resolveAppEnvironment } from './app-environment'
export default defineConfig(({ command }) => {
  const env = command === 'serve' ? resolveAppEnvironment() : undefined

  return {
    base: './',
    plugins: [tailwindcss()],
    server: env
      ? { host: env.host, port: env.port, strictPort: true }
      : undefined,
    build: { target: 'es2022' }
  }
})
