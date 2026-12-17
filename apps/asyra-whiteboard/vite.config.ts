import production from './vite.build.config'
import { createRoomService } from './server/rooms'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { APP_ROOT, appEnvironment } from './app-environment'
export default defineConfig(({ command, mode }) => {
  const root = APP_ROOT
  const address = command === 'serve' ? appEnvironment(mode).url : undefined
  const server = address
    ? { host: address.hostname, port: Number(address.port), strictPort: true }
    : undefined

  return {
    ...production,
    root,
    plugins: [
      ...production.plugins,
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
    server,
    preview: server
  }
})
