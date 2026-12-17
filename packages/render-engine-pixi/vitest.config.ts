import { configDefaults, defineConfig } from 'vitest/config'
export default defineConfig({
  envDir: false,
  test: {
    outputFile: { junit: 'coverage/junit.xml' },
    exclude: [...configDefaults.exclude, 'dist/**', '**/*-browser.test.ts'],
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'node'
  }
})
