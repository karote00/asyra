import { createToolLibraryManagementMiddleware } from './server/local-tool-management'
import { createAiStatusMiddleware } from './server/ai-status'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { loadEnvironment, resolveEnvironment } from './app-environment.mjs'
import { createDocumentDatabaseMiddleware } from './e2e/document-database-middleware.mjs'
import { createVTracerMiddleware } from './vtracer-tool-server.mjs'
import { createActionBatchMiddleware } from './server/action-batch'

const appEnvironment = resolveEnvironment(loadEnvironment())
const ownsTestServer = process.env.E2E_OWN_SERVERS === '1'
const browserOpenTarget = ownsTestServer ? false : '/?fileId=my-design'
const enablesE2eDocumentDatabase = process.env.E2E_DOCUMENT_DATABASE === '1'

const createVTracerPlugin = (): Plugin => ({
  name: 'vtracer-tool',

  configureServer(server) {
    server.middlewares.use(createVTracerMiddleware())
  },

  configurePreviewServer(server) {
    server.middlewares.use(createVTracerMiddleware())
  }
})

const createActionBatchPlugin = (): Plugin => ({
  name: 'action-batch-server',

  configureServer(server) {
    const actionBatch = createActionBatchMiddleware()

    server.middlewares.use(actionBatch)
    server.httpServer?.once('close', () => {
      void actionBatch.dispose()
    })
    server.middlewares.use(createAiStatusMiddleware(actionBatch.sources))
    server.middlewares.use(createToolLibraryManagementMiddleware())
  },

  configurePreviewServer(server) {
    const actionBatch = createActionBatchMiddleware()

    server.middlewares.use(actionBatch)
    server.httpServer?.once('close', () => {
      void actionBatch.dispose()
    })
    server.middlewares.use(createAiStatusMiddleware(actionBatch.sources))
    server.middlewares.use(createToolLibraryManagementMiddleware())
  }
})

const createDocumentDatabaseTestPlugin = (): Plugin => ({
  name: 'e2e-document-database',

  configureServer(server) {
    server.middlewares.use(createDocumentDatabaseMiddleware())
  }
})

export default defineConfig({
  plugins: [
    tailwindcss(),
    ...(enablesE2eDocumentDatabase ? [createDocumentDatabaseTestPlugin()] : []),
    createActionBatchPlugin(),
    createVTracerPlugin(),
    react()
  ],
  server: {
    host: appEnvironment.viteHost,
    port: appEnvironment.vitePort,
    open: browserOpenTarget,
    // Keep file invalidation for Inspector source mutations without reloading active tests.
    ...(ownsTestServer ? { hmr: false } : {})
  },
  esbuild: {
    target: 'esnext'
  },
  publicDir: 'public',
  build: {
    outDir: 'dist/frontend',
    assetsDir: 'assets',
    emptyOutDir: true
  }
})
