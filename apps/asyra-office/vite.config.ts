import production from './vite.build.config'
import { defineConfig } from 'vite'
import { operationsPlugin } from './server/plugin'
import { resolveAppEnvironment } from './app-environment'
export default defineConfig(({ command }) => {
  const environment = command === 'serve' ? resolveAppEnvironment() : undefined

  return {
    ...production,
    plugins: [
      ...production.plugins,
      environment && operationsPlugin(environment.url)
    ],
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
      : {})
  }
})
