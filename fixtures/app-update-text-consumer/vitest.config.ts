import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/__tests__/setup-canvas.ts'],
    fileParallelism: false
  }
})
