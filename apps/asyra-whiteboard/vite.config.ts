import { createRoomService } from './server/rooms'
import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const url = new URL(process.env.APP_URL ?? env.APP_URL)

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'board-rooms',

        configureServer(server) {
          server.middlewares.use(
            createRoomService(resolve(process.cwd(), '.local/rooms')).middleware
          )
        },

        configurePreviewServer(server) {
          server.middlewares.use(
            createRoomService(resolve(process.cwd(), '.local/rooms')).middleware
          )
        }
      }
    ],
    base: './',
    server: { host: url.hostname, port: Number(url.port), strictPort: true },
    preview: { host: url.hostname, port: Number(url.port), strictPort: true },
    build: { target: 'es2022', outDir: 'dist/frontend' }
  }
})
