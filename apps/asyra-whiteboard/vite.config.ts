import { createRoomService } from './server/rooms'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { appEnvironment } from './app-environment'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig(({ mode }) => {
  const { root, url } = appEnvironment(mode)

  return {
    root,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'board-rooms',

        configureServer(server) {
          server.middlewares.use(
            createRoomService(resolve(root, '.local/rooms')).middleware
          )
        },

        configurePreviewServer(server) {
          server.middlewares.use(
            createRoomService(resolve(root, '.local/rooms')).middleware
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
