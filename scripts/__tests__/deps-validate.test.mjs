import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  discoverDependencies,
  extractInternalImports,
  resolveWorkspaceImport,
  validateDependencies,
  validateSourceImports
} from '../deps-validate.js'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const workspaceNames = new Set([
  '@asyra/render-engine',
  '@asyra/reactive-events',
  '@asyra/ui-context'
])

test('resolves a public package subpath to its owning workspace', () => {
  assert.equal(
    resolveWorkspaceImport('@asyra/render-engine/testing', workspaceNames),
    '@asyra/render-engine'
  )
})

test('extracts source imports without treating comments as dependencies', () => {
  const source = `
    /** import { idCounter } from '@asyra/sid' */
    // require('@asyra/naming')
    import type { RenderEngine } from '@asyra/render-engine'
    export { EventTypes } from '@asyra/reactive-events'
    const testing = import('@asyra/render-engine/testing')
    type UIContext = import('@asyra/ui-context').UIContext
    const preset = import('@asyra/preset', { with: { type: 'json' } })
    vi.mock('@asyra/core', () => ({}))
    /** @type {import('@asyra/render').Render} */
    const render = null
  `

  assert.deepEqual(
    new Set(extractInternalImports(source, 'example.ts')),
    new Set([
      '@asyra/render-engine',
      '@asyra/reactive-events',
      '@asyra/render-engine/testing',
      '@asyra/ui-context',
      '@asyra/preset',
      '@asyra/core',
      '@asyra/render'
    ])
  )
})

test('discovers every workspace family declared by the root manifest', async () => {
  const result = await discoverDependencies(repositoryRoot)
  const discoveredWorkspaceNames = new Set(
    result.workspaces.map((workspace) => workspace.name)
  )

  assert.equal(result.setupError, undefined)
  assert.ok(discoveredWorkspaceNames.has('@asyra/asyra-design'))
  assert.ok(discoveredWorkspaceNames.has('@asyra/render-engine'))
  assert.ok(discoveredWorkspaceNames.has('create-asyra-design-app'))
})

test('requires production imports in dependencies', () => {
  assert.deepEqual(
    validateSourceImports({
      workspaceName: '@asyra/preset',
      relativeFile: 'src/ui/register-properties.ts',
      source: "import type { UIContext } from '@asyra/ui-context'",
      dependencies: [],
      devDependencies: ['@asyra/ui-context'],
      workspaceNames
    }),
    ['@asyra/ui-context']
  )
})

test('dependency scans visit just selected owners and still resolve peer types and private SDK inputs', async (t) => {
  const parent = path.join(repositoryRoot, 'tmp/dependency-fixtures')

  fs.mkdirSync(parent, { recursive: true })
  const rootDir = fs.mkdtempSync(path.join(parent, 'owners-'))

  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }))

  const write = (file, contents) => {
    const target = path.join(rootDir, file)

    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(
      target,
      typeof contents === 'string' ? contents : JSON.stringify(contents)
    )
  }

  write('package.json', { workspaces: ['sdk/*', 'packages/*'] })
  write('packages/types/package.json', { name: '@asyra/types' })
  write('packages/types/index.ts', "import { broken } from '@asyra/missing'")
  write('sdk/editor/package.json', {
    name: '@asyra/editor',
    peerDependencies: { '@asyra/types': '*' },
    devDependencies: { '@asyra/utils': '*' },
    files: ['dist']
  })
  write('packages/utils/package.json', { name: '@asyra/utils' })
  write('sdk/editor/src/index.ts', "import type { Input } from '@asyra/types'")
  write(
    'sdk/editor/build-inputs/init.ts',
    "import { build } from '@asyra/utils'"
  )
  const options = { rootDir, directories: ['sdk/editor'] }
  const result = await validateDependencies(options)

  assert.deepEqual(
    result.workspaces.map((w) => w.name),
    ['@asyra/editor']
  )
  assert.equal(result.missingDependencies.size, 0)
  write('sdk/editor/src/index.ts', "import { build } from '@asyra/utils'")
  assert.ok(
    (await validateDependencies(options)).missingDependencies.has(
      '@asyra/editor'
    )
  )
  const selected = ['sdk/editor/build-inputs/init.ts']
  const delta = await validateDependencies({ ...options, files: selected })

  const mixed = await validateDependencies({
    ...options,
    directories: ['sdk/editor', 'packages/types'],
    files: selected,
    fullDirectories: ['packages/types']
  })

  assert.equal(mixed.missingDependencies.has('@asyra/editor'), false)
  assert.ok(mixed.missingDependencies.has('@asyra/types'))
  assert.deepEqual(mixed.scanned, selected)
  assert.deepEqual(delta.scanned, selected)
  assert.equal(delta.missingDependencies.size, 0)
  const invalid = 'sdk/editor/src/index.ts'

  assert.ok(
    (
      await validateDependencies({ ...options, files: [invalid] })
    ).missingDependencies.has('@asyra/editor')
  )
  for (const files of [
    [],
    ['sdk/editor/unknown.ts'],
    ['packages/types/index.ts'],
    [invalid, invalid]
  ]) {
    await assert.rejects(
      validateDependencies({ ...options, files }),
      /dependency file/
    )
  }

  const full = await validateDependencies({ rootDir })

  assert.ok(full.missingDependencies.has('@asyra/types'))
  for (const directories of [[], ['unknown'], ['sdk/editor', 'sdk/editor']]) {
    await assert.rejects(
      validateDependencies({ rootDir, directories }),
      /workspace/
    )
  }
})

test('repository tests cannot indirectly start a full real dependency scan', async () => {
  for (const options of [
    {},
    { directories: ['packages/utils'] },
    { files: ['packages/utils/package.json'] }
  ]) {
    await assert.rejects(
      validateDependencies({ rootDir: repositoryRoot, ...options }),
      /standalone/
    )
  }

  const library = await import('../deps-validate.js')

  assert.ok(!Object.hasOwn(library, 'main'))
})

test('allows test imports declared in devDependencies', () => {
  assert.deepEqual(
    validateSourceImports({
      workspaceName: '@asyra/preset',
      relativeFile: 'src/__tests__/selection-subscriptions.test.ts',
      source: "import { EventTypes } from '@asyra/reactive-events'",
      dependencies: [],
      devDependencies: ['@asyra/reactive-events'],
      workspaceNames
    }),
    []
  )
})

test('allows declared development imports in workspace-root E2E helpers', () => {
  for (const relativeFile of [
    'e2e/browser-probe.ts',
    'e2e/helpers/browser-entry.mts',
    'e2e\\helpers\\browser-entry.cjs'
  ]) {
    assert.deepEqual(
      validateSourceImports({
        workspaceName: '@asyra/preset',
        relativeFile,
        source: "export { probe } from '@asyra/render-engine/testing'",
        dependencies: [],
        devDependencies: ['@asyra/render-engine'],
        workspaceNames
      }),
      [],
      relativeFile
    )
  }
})

test('still rejects undeclared and unknown packages in E2E helpers', () => {
  assert.deepEqual(
    validateSourceImports({
      workspaceName: '@asyra/preset',
      relativeFile: 'e2e/helpers/browser-entry.ts',
      source: `
        export { probe } from '@asyra/render-engine/testing'
        import { missing } from '@asyra/unknown-workspace'
      `,
      dependencies: [],
      devDependencies: ['@asyra/reactive-events'],
      workspaceNames
    }),
    ['@asyra/render-engine', '@asyra/unknown-workspace']
  )
})

test('does not classify production paths or similar names as E2E helpers', () => {
  for (const relativeFile of [
    'src/e2e/browser-probe.ts',
    'src/browser-probe.ts',
    'e2e-support/browser-probe.ts',
    'e2e.ts'
  ]) {
    assert.deepEqual(
      validateSourceImports({
        workspaceName: '@asyra/preset',
        relativeFile,
        source: "export { EventTypes } from '@asyra/reactive-events'",
        dependencies: [],
        devDependencies: ['@asyra/reactive-events'],
        workspaceNames
      }),
      ['@asyra/reactive-events'],
      relativeFile
    )
  }
})

test('allows a workspace to import one of its own public subpaths', () => {
  assert.deepEqual(
    validateSourceImports({
      workspaceName: '@asyra/render-engine',
      relativeFile: 'src/__tests__/contract.test.ts',
      source:
        "import { runRenderEngineContract } from '@asyra/render-engine/testing'",
      dependencies: [],
      devDependencies: [],
      workspaceNames
    }),
    []
  )
})

test('private SDK build imports follow explicit package files without exempting published sources', () => {
  const validate = (packedFiles, relativeFile = 'build-inputs/workspace.ts') =>
    validateSourceImports({
      workspaceName: '@asyra/example',
      relativeFile,
      source: "import { editor } from '@asyra/ui-context'",
      dependencies: [],
      devDependencies: ['@asyra/ui-context'],
      packedFiles,
      workspaceNames
    })

  assert.deepEqual(validate(['dist', 'README.md', 'examples', 'llms.txt']), [])
  assert.deepEqual(validate(['dist', 'examples'], 'build.mjs'), [])
  for (const files of [
    ['dist', 'build-inputs'],
    ['dist', 'build-inputs/workspace.ts'],
    ['dist', './build-inputs/'],
    ['dist', 'build.mjs'],
    ['dist', '**/*'],
    ['dist', '.'],
    ['src']
  ]) {
    assert.deepEqual(validate(files), ['@asyra/ui-context'])
  }

  for (const source of [
    'src/index.ts',
    'examples/main.js',
    'build-inputs-extra/main.ts'
  ]) {
    assert.deepEqual(validate(['dist', 'examples', 'llms.txt'], source), [
      '@asyra/ui-context'
    ])
  }
})
