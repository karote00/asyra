import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const server = { host: '127.0.0.1', port: 5208, strictPort: true }

export default defineConfig({
  plugins: [tailwindcss(), react()],
  base: './',
  server,
  preview: server,
  build: {
    target: 'es2022',
    rolldownOptions: { input: ['index.html', 'panel.html', 'prepare.html'] }
  }
})
