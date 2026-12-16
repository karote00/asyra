import type { UserConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default {
  base: './',
  plugins: [react(), tailwindcss()],
  build: { target: 'es2022', outDir: 'dist/frontend' }
} satisfies UserConfig
