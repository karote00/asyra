import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { lockedPackages } from '../../ci/planning/locks.mjs'
import { toolStore } from '../../ci/execution/installation.mjs'
import { inventoryTree } from '../../ci/execution/artifacts.mjs'

function fixture(t) {
  const inventory = workingSource()
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const [{ material: record }] = registry.resources({
    runner: 'node',
    tools: ['js-yaml']
  })
  const source = inventory.select({ ...record, presence: [] })

  return {
    source,
    record,
    parent: testFolder(t),
    cache: path.resolve('.yarn/cache')
  }
}

test('one offline install, a verified warm restore, and a missing resource charge separate work', (t) => {
  const ctx = fixture(t)
  const { record } = ctx
  const cold = toolStore(ctx)
  const tool = cold.prepare(record)

  assert.deepEqual(cold.prepare(record), tool)
  assert.equal(cold.effects.length, 1)
  assert.equal(cold.effects[0].action, 'install')
  assert.ok(cold.effects[0].pid > 0)
  assert.equal(
    fs.existsSync(path.join(tool.path, 'js-yaml/package.json')),
    true
  )
  for (const unused of [
    'eslint',
    'typescript',
    'playwright',
    '@asyra',
    'vitest'
  ]) {
    assert.equal(fs.existsSync(path.join(tool.path, unused)), false)
  }

  const warm = toolStore({
    ...ctx,

    restore: () => tool,

    authenticate: (r) => r === tool
  })

  assert.deepEqual(warm.prepare(record), tool)
  assert.deepEqual(
    warm.effects.map((x) => x.action),
    ['restore']
  )
  const expired = toolStore({
    ...ctx,

    restore: () => null
  })
  const replacement = expired.prepare(record)

  assert.equal(replacement.digest, tool.digest)
  assert.notEqual(replacement.path, tool.path)
  assert.equal(expired.effects[0].action, 'install')
  assert.throws(
    () =>
      toolStore({
        ...ctx,

        restore: () => tool
      }).prepare(record),
    /unverified/i
  )
  const altered = { ...record, owner: 'different' }

  assert.throws(() => cold.prepare(altered), /collision/i)
  fs.appendFileSync(path.join(tool.path, 'js-yaml/package.json'), ' ')
  assert.throws(
    () =>
      toolStore({
        ...ctx,

        restore: () => tool,

        authenticate: () => true
      }).prepare(record),
    /changed/i
  )
})
test('installations reject a changed lock or active configuration before launching Yarn', (t) => {
  const ctx = fixture(t)
  const { record } = ctx
  const store = toolStore(ctx)

  for (const change of [
    { lock: '0'.repeat(64) },
    { dependencies: { 'js-yaml': 'file:../../invalid' } },
    { resolutions: { 'js-yaml': 'npm:4.3.2' } }
  ]) {
    assert.throws(
      () =>
        store.prepare({ ...record, project: { ...record.project, ...change } }),
      /lock|installation|protocol/i
    )
  }

  assert.equal(store.effects.length, 0)
  const original = ctx.source.bytes

  for (const text of [
    'plugins: [unsafe]',
    'yarnPath: evil.js',
    'enableScripts: true'
  ]) {
    const dirty = toolStore({
      ...ctx,
      source: {
        bytes: (file) =>
          file === '.yarnrc.yml' ? Buffer.from(text) : original(file)
      }
    })

    assert.throws(() => dirty.prepare(record), /configuration/i)
    assert.deepEqual(dirty.effects, [])
  }
})
test('projected locks contain every reachable descriptor and no unrelated packages, scripts or workspaces', () => {
  const inventory = workingSource()
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const locks = lockedPackages(
    inventory.read('yarn.lock'),
    JSON.parse(inventory.read('package.json')).resolutions
  )

  for (const tools of [
    ['typescript'],
    ['context-rag'],
    ['eslint', 'typescript-eslint'],
    ['next']
  ]) {
    const [r] = registry.resources({ runner: 'node', tools })
    const text = locks.focus(r.project)

    assert.ok(text.includes(tools[0] + '@'))
    assert.doesNotMatch(text, /workspace:|playwright-core@|puppeteer-core@/)
    const reduced = lockedPackages(text, r.project.resolutions)

    reduced.verify(r.project)
    assert.throws(() => locks.verify(r.project), /unexpected/i)
  }
})
test('archives reject escaped, absolute, dangling or circular links and unaccounted files', (t) => {
  const dir = testFolder(t)
  const name = path.join(dir, 'link')

  fs.writeFileSync(path.join(dir, 'file'), 'value')
  const first = inventoryTree(dir)

  for (const target of ['../outside', '/absolute', 'missing', 'link']) {
    fs.symlinkSync(target, name)
    assert.throws(() => inventoryTree(dir))
    fs.unlinkSync(name)
  }

  fs.symlinkSync('file', name)
  assert.notEqual(first.digest, inventoryTree(dir).digest)
})
