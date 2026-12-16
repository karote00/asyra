import { defineConfig } from 'vitest/config'

if (!process.env.NATIVE_DELIVERY_CODEX?.trim()) {
  throw new Error(
    'Set NATIVE_DELIVERY_CODEX before requesting the native tests.'
  )
}

export default defineConfig({
  envDir: false,
  test: {
    include: ['src/**/native-*.test.mjs'],
    testTimeout: 0,
    hookTimeout: 0
  }
})
