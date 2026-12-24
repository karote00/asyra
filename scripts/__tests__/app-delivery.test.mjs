import assert from 'node:assert/strict'
import { copyTemplateSources } from '../copy-template-sources.mjs'
import {
  existsSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { URL } from 'node:url'
import test from 'node:test'

for (const product of ['asyra-design', 'asyra-whiteboard']) {
  test(
    product + ' delivers App sources without repository build tools',
    (t) => {
      const root = join('create-app', product, 'template')
      const manifest = JSON.parse(
        readFileSync(join(root, 'package.json'), 'utf8')
      )

      const app = JSON.parse(
        readFileSync(join('apps', product, 'package.json'), 'utf8')
      )

      assert.deepEqual(app.exports, manifest.exports)
      assert.deepEqual(manifest.exports, {
        './workspace': './src/workspace.tsx'
      })
      assert.doesNotMatch(
        JSON.stringify(manifest),
        /workspace:|\.\.\/\.\.\/node_modules/
      )
      for (const name of [
        'test-data/knowledge-evaluation/README.md',
        'sdk-build.mjs',
        'sdk.config.mjs',
        'sdk-types.mjs',
        'packages',
        '.env',
        '.local'
      ]) {
        assert.equal(existsSync(join(root, name)), false, name)
      }

      // Release checks compare the entire committed template. During development
      // exercise the same copy step with current sources in an isolated directory.
      mkdirSync('tmp', { recursive: true })
      const scratch = mkdtempSync('tmp/editor-sources-')

      t.after(() => rmSync(scratch, { recursive: true, force: true }))
      const input = join(scratch, 'input')
      const output = join(scratch, 'output')

      mkdirSync(join(input, 'src'), { recursive: true })
      mkdirSync(join(input, '.local'))
      const files = new Map()

      for (const name of [
        '.env.example',
        'src/workspace.tsx',
        'vite.build.config.ts',
        'vite.config.ts'
      ]) {
        const bytes = readFileSync(join('apps', product, name))
        const committed = readFileSync(join(root, name))

        if (name === manifest.exports['./workspace'].slice(2)) {
          const entry =
            product === 'asyra-design'
              ? 'export function mount('
              : 'export async function mountWorkspace('

          assert.ok(bytes.includes(entry))
          assert.ok(committed.includes(entry))
        } else {
          assert.deepEqual(committed, bytes)
        }

        files.set(name, bytes)
        writeFileSync(join(input, name), bytes)
      }

      copyTemplateSources(input, output, true)
      assert.equal(existsSync(join(output, '.local')), false)
      for (const [name, bytes] of files) {
        assert.deepEqual(readFileSync(join(output, name)), bytes)
      }
    }
  )
}

for (const directory of [
  'apps/asyra-whiteboard',
  'create-app/asyra-whiteboard/template',
  'create-app/starter-app/template'
]) {
  test(directory + ' disables Vitest case and hook deadlines', async () => {
    const { default: config } = await import(
      new URL(`../../${directory}/vitest.config.ts`, import.meta.url).href
    )

    assert.equal(config.test.testTimeout, 0)
    assert.equal(config.test.hookTimeout, 0)
  })
}

test('provider cleanups belong to their registration even when a host is reused', async () => {
  const { createEditorStore } =
    await import('../../sdk/sdk-components/src/shared/react/editor.ts')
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
  const { validateWorkspace } = await import('../sdk-workspace-contract.mjs')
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

test('API generation keeps handwritten sources intact and binds only current public methods', async () => {
  const { generateApi, defineApp } = await import('../sdk-generate.mjs')
  const { mkdtemp, mkdir, rm, writeFile } = await import('node:fs/promises')
  const api = {
    custom: ['reopen'],
    commands: ['edit'],
    queries: ['read'],
    subscriptions: ['listen'],
    selection: { method: 'listen' }
  }

  for (const change of [
    { commands: ['read'] },
    { queries: ['__proto__'] },
    { commands: ['destroy'] },
    { commands: ['reopen'] },
    { queries: [null] },
    { selection: { method: 'edit' } },
    { subscriptions: undefined }
  ]) {
    assert.throws(() => defineApp({ api: { ...api, ...change } }), /Invalid/)
  }

  await mkdir('tmp', { recursive: true })
  const dir = await mkdtemp('tmp/api-')

  try {
    const source = join(dir, 'manual.ts')

    await writeFile(source, 'manual')

    const build = async (name, config) => {
      const stage = join(dir, name)

      await mkdir(stage)
      await generateApi(stage, config)

      return join(stage, 'generated/api.ts')
    }

    const file = await build('first', api)
    const identical = await build('repeat', api)

    assert.equal(readFileSync(file, 'utf8'), readFileSync(identical, 'utf8'))

    await assert.rejects(generateApi(join(dir, 'first'), api), /EEXIST/)
    const { bindApi } = await import('node:url').then(
      ({ pathToFileURL }) => import(pathToFileURL(file))
    )
    let owner = {
      value: 2,

      edit(n) {
        this.value += n
      },

      read() {
        return this.value
      },

      listen() {
        return () => undefined
      },

      internal() {
        throw Error('private')
      }
    }
    const bound = bindApi(() => owner)

    assert.deepEqual(Object.keys(bound).sort(), ['edit', 'read'])
    owner = { ...owner, value: 10 }
    bound.edit(2)
    assert.equal(bound.read(), 12)
    const next = await build('next', { ...api, commands: [] })

    assert.doesNotMatch(readFileSync(next, 'utf8'), /"edit"/)
    assert.equal(readFileSync(source, 'utf8'), 'manual')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
