import { defineConfig } from 'vitest/config'

// Exercise the same built public package entries as the running App. Aliasing
// only spatial-contract creates a second admission owner with different identity.
export default defineConfig({
  test: {
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'node',
    include: ['src/**/__tests__/*.test.ts'],
    fileParallelism: false
  }
})
