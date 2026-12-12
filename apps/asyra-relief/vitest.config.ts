import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    include: ['src/**/__tests__/*.test.ts'],
    testTimeout: 0,
    hookTimeout: 0,
    fileParallelism: false,
    bail: 1
  }
})
