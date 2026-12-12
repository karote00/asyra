import { defineConfig } from 'vite'
import { operationsPlugin } from './server/plugin'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolveAppEnvironment } from './app-environment'
export default defineConfig(({ command }) => {
  const environment = command === 'serve' ? resolveAppEnvironment() : undefined

  return {
    plugins: [
      react(),
      tailwindcss(),
      environment && operationsPlugin(environment.url)
    ],
    base: './',
    ...(environment
      ? {
          server: {
            host: environment.host,
            port: environment.port,
            strictPort: true,
            fs: {
              deny: [
                '.env',
                '.env.*',
                '*.{crt,pem}',
                '**/.git/**',
                '**/.office-data/**'
              ]
            }
          }
        }
      : {}),
    build: {
      target: 'es2022',
      rollupOptions: { input: ['index.html', 'operations.html'] }
    }
  }
})
