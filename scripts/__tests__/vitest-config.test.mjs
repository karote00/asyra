import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { URL } from 'node:url'

function manualTests() {
  const policy = JSON.parse(
    readFileSync(new URL('../ci/test-cadence.json', import.meta.url), 'utf8')
  )

  return new Map(
    Object.entries(policy.workspaces.manual).flatMap(([key, files]) =>
      files.map((file) => [file, key])
    )
  )
}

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

test('Pixi source discovery excludes browser probes even when a shell enables them', async () => {
  const { default: source } =
    await import('../../packages/render-engine-pixi/vitest.config.ts')
  const manualWorkspaceTests = manualTests()
  const files = [...manualWorkspaceTests]
    .filter(([, gate]) => gate === 'HIERARCHY_PROBE_BROWSER')
    .map(([file]) => file.slice('packages/render-engine-pixi/'.length))

  assert.ok(files.length)
  for (const file of files) {
    assert.ok(source.test.exclude?.includes(file), file)
  }
})

test('ordinary runtime tests exclude native integrations regardless of the inherited environment', async () => {
  const { default: configure } =
    await import('../../packages/ai-agent-runtime/vitest.config.ts')
  const manualWorkspaceTests = manualTests()
  const prefix = 'packages/ai-agent-runtime/'
  const files = [...manualWorkspaceTests.keys()]
    .filter((f) => f.startsWith(prefix))
    .map((f) => f.slice(prefix.length))

  assert.ok(files.length)
  const ordinary = configure({ mode: 'test' }).test

  for (const file of files) {
    assert.ok(ordinary.exclude.includes(file), file)
  }

  assert.deepEqual(configure({ mode: 'native' }).test.include, files)
})
