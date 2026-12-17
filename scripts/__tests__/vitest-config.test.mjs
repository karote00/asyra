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

test('Framework test discovery keeps sources and ignores compiled copies', async () => {
  for (const configPath of [
    'packages/ai-agent-runtime/vitest.config.ts',
    'packages/collaboration/vitest.config.ts',
    'packages/core/vitest.config.ts',
    'packages/design-system/vitest.config.ts',
    'packages/factory/vitest.config.ts',
    'packages/feature-system/vitest.config.ts',
    'packages/input-system/vitest.config.ts',
    'packages/persistence/vitest.config.ts',
    'packages/preset/vitest.config.ts',
    'packages/props-manager/vitest.config.ts',
    'packages/reactive-events/vitest.config.ts',
    'packages/render-engine-pixi/vitest.config.ts',
    'packages/render-engine/vitest.config.ts',
    'packages/render/vitest.config.ts',
    'packages/scene-tree/vitest.config.ts',
    'packages/selection/vitest.config.ts',
    'packages/system-context/vitest.config.ts',
    'packages/ui-context/vitest.config.ts',
    'packages/utils/vitest.config.ts'
  ]) {
    const { default: config } = await import(
      new URL(`../../${configPath}`, import.meta.url).href
    )

    const excluded = (file) =>
      config.test.exclude?.some((pattern) => matchesGlob(file, pattern)) ??
      false

    assert.equal(
      config.test.outputFile?.junit,
      'coverage/junit.xml',
      configPath
    )
    assert.ok(excluded('dist/__tests__/unit.test.js'), configPath)
    assert.ok(excluded('node_modules/lib/test.spec.js'), configPath)
    assert.ok(!excluded('src/__tests__/unit.test.ts'), configPath)
  }
})
