import type { UserConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default {
  base: './',
  plugins: [tailwindcss(), react()],
  build: { target: 'es2022' },
  worker: { format: 'es' }
} satisfies UserConfig
