import { defineConfig } from 'vitest/config'

if (!process.env.NATIVE_DELIVERY_CODEX?.trim()) {
  throw new Error(
    'Set NATIVE_DELIVERY_CODEX before requesting a native handoff.'
  )
}

export default defineConfig({
  envDir: false,
  publicDir: false,
  test: {
    include: ['server/__tests__/native-*.integration.test.ts'],
    testTimeout: 0,
    hookTimeout: 0
  }
})
