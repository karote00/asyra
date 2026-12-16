import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    deps: { interopDefault: false },
    include: ['src/**/__tests__/**/*.manual.test.ts'],
    maxWorkers: 1,
    testTimeout: 0,
    hookTimeout: 0
  }
})
