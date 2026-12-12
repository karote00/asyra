import { defineConfig } from 'vite'
import { scenePlugin } from './server/scene-plugin'
import { operationsPlugin } from './server/plugin'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolveAppEnvironment } from './app-environment'
export default defineConfig(({ command }) => {
  const environment = command === 'serve' ? resolveAppEnvironment() : undefined

  return {
    plugins: [
      scenePlugin(),
      react(),
      tailwindcss(),
      environment && operationsPlugin(environment.url)
    ],
    base: './',
    optimizeDeps: {
      include: [
        '@asyra/core',
        '@asyra/preset',
        '@asyra/preset/spatial',
        '@asyra/preset/spatial-contract'
      ]
    },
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
    build: { target: 'es2022' }
  }
})
