import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { matchesGlob } from 'node:path'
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

test('Pixi source discovery excludes browser probes even when a shell enables them', async () => {
  const { default: source } =
    await import('../../packages/render-engine-pixi/vitest.config.ts')
  const { manualWorkspaceTests } = await import('../ci-cadence.mjs')
  const files = [...manualWorkspaceTests]
    .filter(([, gate]) => gate === 'HIERARCHY_PROBE_BROWSER')
    .map(([file]) => file.slice('packages/render-engine-pixi/'.length))

  assert.ok(files.length)
  for (const file of files) {
    assert.ok(source.test.exclude?.includes(file), file)
  }

  const { readFileSync } = await import('node:fs')
  const browser = readFileSync(
    new URL(
      '../../packages/render-engine-pixi/vitest.browser.config.ts',
      import.meta.url
    ),
    'utf8'
  )

  assert.match(browser, /include:\s*browserFiles/)
})

test('Framework test discovery keeps sources and ignores compiled copies', async () => {
  const packages = new URL('../../packages/', import.meta.url)

  for (const entry of readdirSync(packages, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue
    }

    const { default: config } = await import(
      new URL(entry.name + '/vitest.config.ts', packages).href
    )

    const excluded = (file) =>
      config.test.exclude?.some((pattern) => matchesGlob(file, pattern)) ??
      false

    assert.equal(
      config.test.outputFile?.junit,
      'coverage/junit.xml',
      entry.name
    )
    assert.ok(excluded('dist/__tests__/unit.test.js'), entry.name)
    assert.ok(excluded('node_modules/lib/test.spec.js'), entry.name)
    assert.ok(!excluded('src/__tests__/unit.test.ts'), entry.name)
  }
})
