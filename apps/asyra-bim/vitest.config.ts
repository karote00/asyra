import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: {
    alias: {
      '@asyra/preset/spatial-contract': fileURLToPath(
        new URL(
          '../../packages/preset/src/spatial-contract.ts',
          import.meta.url
        )
      )
    }
  },
  test: {
    environment: 'node',
    include: ['src/**/__tests__/*.test.ts'],
    fileParallelism: false
  }
})
