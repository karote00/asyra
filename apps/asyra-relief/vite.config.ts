import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const server = { host: '127.0.0.1', port: 5196, strictPort: true }

export default defineConfig({
  plugins: [tailwindcss(), react()],
  base: './',
  server,
  preview: server,
  build: {
    target: 'es2022',
    rollupOptions: { input: ['index.html', 'monitor.html'] }
  }
})
