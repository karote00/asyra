import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    outputFile: { junit: 'coverage/junit.xml' },
    exclude: [...configDefaults.exclude, 'dist/**'],
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'jsdom',
    setupFiles: ['./test-setup.ts']
  }
})
