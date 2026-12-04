import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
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
  const result = await validateDependencies({ rootDir: repositoryRoot })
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

test('validates SDK peer types and private build inputs from their packed owners', async () => {
  const { missingDependencies } = await validateDependencies({
    rootDir: repositoryRoot
  })

  for (const owner of [
    '@asyra/design',
    '@asyra/sdk-components',
    '@asyra/simulation',
    '@asyra/whiteboard'
  ]) {
    assert.deepEqual([...(missingDependencies.get(owner) ?? [])], [])
  }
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

test('validates the real E2E browser helper against its development dependencies', () => {
  const directory = path.join(repositoryRoot, 'apps/asyra-design')
  const manifest = JSON.parse(
    fs.readFileSync(path.join(directory, 'package.json'), 'utf8')
  )
  const relativeFile = 'e2e/hierarchy-handoff-probe.ts'

  assert.ok(manifest.devDependencies['@asyra/reactive-events'])
  assert.equal(manifest.dependencies['@asyra/reactive-events'], undefined)
  assert.deepEqual(
    validateSourceImports({
      workspaceName: manifest.name,
      relativeFile,
      source: fs.readFileSync(path.join(directory, relativeFile), 'utf8'),
      dependencies: Object.keys(manifest.dependencies),
      devDependencies: Object.keys(manifest.devDependencies),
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
