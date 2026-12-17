import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'collaboration-server.ts',
    target: 'node18',
    outDir: 'dist/collaboration-server',
    emptyOutDir: true,
    rolldownOptions: {
      external: ['ws'],
      output: {
        entryFileNames: 'collaboration-server.js'
      }
    }
  },
  ssr: {
    noExternal: true
  }
})
