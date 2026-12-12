import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['./src/test-support/setup-canvas.ts']
  }
})
