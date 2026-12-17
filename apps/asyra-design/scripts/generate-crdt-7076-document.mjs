import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  mode: 'production',
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  ssr: { noExternal: ['lodash'], optimizeDeps: { include: ['lodash'] } }
})

try {
  await server.ssrLoadModule('/scripts/generate-crdt-7076-document.ts')
} finally {
  await server.close()
}
