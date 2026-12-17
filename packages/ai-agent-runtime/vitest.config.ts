import { configDefaults, defineConfig } from 'vitest/config'
export default defineConfig({
  envDir: false,
  test: {
    outputFile: { junit: 'coverage/junit.xml' },
    exclude: [...configDefaults.exclude, 'dist/**', '**/native-*.test.mjs'],
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'node'
  }
})
