import { defineConfig } from 'vitest/config'

export default defineConfig({
  envDir: false,
  publicDir: false,
  test: {
    include: ['server/__tests__/*.manual.test.ts'],
    testTimeout: 0,
    hookTimeout: 0
  }
})
