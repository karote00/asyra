import { configDefaults, defineConfig } from 'vitest/config'
export default defineConfig({
  envDir: false,
  test: {
    exclude: [...configDefaults.exclude, '**/*-browser.test.ts'],
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'node'
  }
})
