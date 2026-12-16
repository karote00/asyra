import { configDefaults, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

export default mergeConfig(viteConfig, {
  test: {
    exclude: [...configDefaults.exclude, '**/*.manual.test.ts'],
    testTimeout: 0,
    hookTimeout: 0
  }
})
