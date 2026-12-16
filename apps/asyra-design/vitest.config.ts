import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  envDir: false,
  publicDir: false,
  plugins: [react()],
  esbuild: { target: 'esnext' },
  test: {
    include: ['{src,server,scripts,test-data}/**/*.test.{ts,tsx}'],
    exclude: [
      ...configDefaults.exclude,
      '**/*.manual.test.ts',
      'scripts/__tests__/execution-continuity.test.ts',
      'test-data/ai-drawing/__tests__/action-batch-interceptor.test.ts',
      '**/native-*.integration.test.ts'
    ],
    testTimeout: 0,
    hookTimeout: 0
  }
})
