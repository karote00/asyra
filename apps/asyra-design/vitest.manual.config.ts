import { mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

export default mergeConfig(viteConfig, {
  test: {
    include: ['server/__tests__/*.manual.test.ts'],
    testTimeout: 0,
    hookTimeout: 0
  }
})
