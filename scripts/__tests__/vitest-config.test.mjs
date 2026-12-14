import assert from 'node:assert/strict'
import test from 'node:test'
import { URL } from 'node:url'

for (const configPath of [
  'apps/asyra-office/vitest.config.ts',
  'apps/asyra-sim/vitest.config.ts',
  'apps/asyra-fieldscope/vitest.config.ts',
  'apps/asyra-fieldscope/vitest.profile.config.ts',
  'packages/factory/src/__tests__/flow-proof.config.ts',
  'packages/factory/src/__tests__/history-replay.config.ts'
]) {
  test(`${configPath} keeps cases and hooks independent of machine speed`, async () => {
    const { default: config } = await import(
      new URL(`../../${configPath}`, import.meta.url).href
    )

    assert.equal(config.test.testTimeout, 0)
    assert.equal(config.test.hookTimeout, 0)
  })
}
