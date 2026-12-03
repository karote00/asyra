import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

for (const product of ['asyra-design', 'asyra-whiteboard']) {
  test(product + ' delivers App sources without repository build tools', () => {
    const root = join('create-app', product, 'template')
    const manifest = JSON.parse(
      readFileSync(join(root, 'package.json'), 'utf8')
    )

    assert.deepEqual(manifest.exports, { './workspace': './src/workspace.tsx' })
    assert.doesNotMatch(
      JSON.stringify(manifest),
      /workspace:|\.\.\/\.\.\/node_modules/
    )
    for (const name of [
      'sdk-build.mjs',
      'sdk.config.mjs',
      'sdk-types.mjs',
      'packages',
      '.env',
      '.local'
    ]) {
      assert.equal(existsSync(join(root, name)), false, name)
    }

    for (const name of [
      '.env.example',
      'src/workspace.tsx',
      'vite.config.ts'
    ]) {
      assert.deepEqual(
        readFileSync(join(root, name)),
        readFileSync(join('apps', product, name))
      )
    }
  })
}

test('provider cleanups belong to their registration even when a host is reused', async () => {
  const { createEditorStore } = await import('../../sdk/shared/react-editor.ts')
  const events = []
  let detached = 0
  const store = createEditorStore({
    provider: 'TestProvider',

    current: (host) => host.editor,

    listen(host, notify) {
      if (host.invalid) {
        throw Error('unavailable')
      }

      host.notify = notify

      return () => {
        detached++
      }
    }
  })
  const unsubscribe = store.subscribe(() => events.push(store.getSnapshot()))
  const host = { editor: 1 }
  const release = store.bind(host)

  assert.throws(() => store.bind({ editor: 2 }), /one board/)
  host.editor = 3
  host.notify()
  release()
  const id = Symbol()
  const next = store.bind(host, id)

  release()
  assert.equal(store.getDefinition(), id)
  assert.equal(store.getSnapshot(), 3)
  assert.equal(detached, 1)
  unsubscribe()
  next()
  assert.equal(detached, 2)
  assert.deepEqual(events, [1, 3, null, 3])
  assert.throws(() => store.bind({ invalid: true }), /unavailable/)
  assert.equal(store.getSnapshot(), null)
  store.bind(host)()
})

test('workspace configuration rejects a mismatched App and invalid inputs before compilation', async () => {
  const { validateWorkspace } = await import('../sdk-editor-package.mjs')
  const valid = {
    root: process.cwd(),
    packageName: 'example',
    runtime: 'Runtime',
    entry: 'workspace.ts',
    types: {
      files: ['workspace/api.ts'],
      filename: 'api.d.ts',

      prepare: () => true
    },

    validate: () => true
  }

  validateWorkspace(valid, 'example')
  for (const invalid of [
    { packageName: 'other' },
    { entry: '../file.ts' },
    { runtime: 'invalid name' },
    { types: { ...valid.types, files: ['../escape.ts'] } },
    { validate: null }
  ]) {
    assert.throws(
      () => validateWorkspace({ ...valid, ...invalid }, 'example'),
      /Invalid workspace/
    )
  }
})

test('API comparison detects removed re-exports and changed signatures', async (t) => {
  const { compareSurface, publicSurface } = await import('../sdk-api-diff.mjs')
  const { mkdirSync, mkdtempSync, writeFileSync, rmSync } =
    await import('node:fs')

  mkdirSync('tmp', { recursive: true })
  const directory = mkdtempSync('tmp/public-api-')

  t.after(() => rmSync(directory, { recursive: true, force: true }))
  mkdirSync(join(directory, 'dist'))
  writeFileSync(
    join(directory, 'package.json'),
    JSON.stringify({ exports: { '.': { types: './dist/index.d.ts' } } })
  )
  writeFileSync(
    join(directory, 'dist/index.d.ts'),
    "export * from './model.js'"
  )
  const model = join(directory, 'dist/model.d.ts')

  writeFileSync(model, 'export type Id=string; export type Tool=string')
  const before = publicSurface(directory)

  writeFileSync(model, 'export type Id=number;')
  assert.deepEqual(compareSurface(before, publicSurface(directory)), [
    { key: '. Id', change: 'changed' },
    { key: '. Tool', change: 'removed' },
    { key: 'dist/model.d.ts', change: 'changed' }
  ])
})
