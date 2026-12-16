import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import svgr from 'vite-plugin-svgr'

export default defineConfig({
  envDir: false,
  publicDir: false,
  plugins: [
    react(),
    svgr({ svgrOptions: { runtimeConfig: false, icon: true } })
  ],
  test: { testTimeout: 0, hookTimeout: 0 }
})
