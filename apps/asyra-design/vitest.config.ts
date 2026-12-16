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
      '**/native-*.integration.test.ts'
    ],
    testTimeout: 0,
    hookTimeout: 0
  }
})
