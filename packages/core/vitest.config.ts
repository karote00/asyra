import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'jsdom',
    setupFiles: ['./test-setup.ts']
  }
})
