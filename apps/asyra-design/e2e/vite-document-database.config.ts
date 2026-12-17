import { defineConfig, type Plugin } from 'vite'
import app from '../vite.config'
import { createDocumentDatabaseMiddleware } from './document-database-middleware.mjs'

const createDocumentDatabaseTestPlugin = (): Plugin => ({
  name: 'e2e-document-database',

  configureServer(server) {
    server.middlewares.use(createDocumentDatabaseMiddleware())
  }
})

export default defineConfig({
  ...app,
  plugins: [createDocumentDatabaseTestPlugin(), ...(app.plugins ?? [])]
})
