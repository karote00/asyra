import { configDefaults, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(viteConfig, {
  test: {
    outputFile: { junit: 'coverage/junit.xml' },
    exclude: [...configDefaults.exclude, 'dist/**'],
    testTimeout: 0,
    hookTimeout: 0
  }
})
