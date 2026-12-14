import { defineConfig } from 'vitest/config'
import { browserFiles } from './vitest.config.ts'

if (process.env.CI || process.env.HIERARCHY_PROBE_BROWSER !== '1') {
  throw new Error('Explicit local Pixi browser environment required')
}

export default defineConfig({
  test: {
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'node',
    include: browserFiles
  }
})
