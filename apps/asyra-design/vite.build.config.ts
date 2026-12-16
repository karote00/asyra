import type { UserConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default {
  plugins: [tailwindcss(), react()],
  esbuild: {
    target: 'esnext'
  },
  publicDir: 'public',
  build: {
    outDir: 'dist/frontend',
    assetsDir: 'assets',
    emptyOutDir: true
  }
} satisfies UserConfig
