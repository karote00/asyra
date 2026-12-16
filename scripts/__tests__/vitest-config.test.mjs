import { URL } from 'node:url'
import assert from 'node:assert/strict'
import { matchesGlob } from 'node:path'
import test from 'node:test'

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

function assertSource(config, excluded, allowed) {
  assert.equal(typeof config, 'object')
  assert.equal(config.envDir, false)

  const excludes = (file) =>
    config.test.exclude.some((pattern) => matchesGlob(file, pattern))

  for (const file of excluded) {
    assert.ok(excludes(file), file)
  }

  for (const file of allowed) {
    assert.ok(!excludes(file), file)
  }
}

test('Pixi source discovery excludes every browser probe regardless of environment', async () => {
  const { default: source } =
    await import('../../packages/render-engine-pixi/vitest.config.ts')

  assertSource(
    source,
    ['retained-hierarchy', 'shared-program', 'future'].map(
      (name) => 'src/__tests__/' + name + '-browser.test.ts'
    ),
    ['src/__tests__/ordinary.test.ts']
  )
})

test('runtime settings have no mode or environment branch to native tests', async () => {
  const { default: source } =
    await import('../../packages/ai-agent-runtime/vitest.config.ts')

  assertSource(
    source,
    ['inventory-journey', 'provider', 'session-feasibility', 'future'].map(
      (name) => 'src/__tests__/native-' + name + '.test.mjs'
    ),
    [
      'src/__tests__/native-conversation.test.ts',
      'src/__tests__/ordinary.test.mjs'
    ]
  )
})
