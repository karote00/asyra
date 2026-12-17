import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

test('each app and its create-app package share one release version', () => {
  const createAppManifest = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'create-app/asyra-design/package.json'),
      'utf8'
    )
  )
  const appManifest = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'apps/asyra-design/package.json'),
      'utf8'
    )
  )

  assert.equal(createAppManifest.version, appManifest.version)
})

test('Framework site and root share one release version', () => {
  const rootManifest = JSON.parse(
    readFileSync(path.join(repositoryRoot, 'package.json'), 'utf8')
  )
  const siteManifest = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'apps/asyra-framework-site/package.json'),
      'utf8'
    )
  )

  assert.equal(siteManifest.version, rootManifest.version)
})

test('create-app package metadata matches the supported public CLI contract', () => {
  const manifest = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'create-app/asyra-design/package.json'),
      'utf8'
    )
  )

  assert.equal(
    manifest.description,
    'Create a ready-to-use Asyra Design canvas and visual editor app'
  )
  assert.equal(manifest.license, 'MIT')
  assert.deepEqual(manifest.engines, { node: '24.x' })
  assert.equal(manifest.packageManager, 'yarn@4.3.1')
  assert.deepEqual(manifest.repository, {
    type: 'git',
    url: 'git+https://github.com/karote00/asyra.git',
    directory: 'create-app/asyra-design'
  })
  assert.equal(manifest.homepage, 'https://asyra-framework.pages.dev')
  assert.ok(manifest.keywords.includes('canvas-editor'))
  assert.ok(manifest.keywords.includes('visual-editor'))
})

test('root and Core metadata identify the searchable product category', () => {
  const rootManifest = JSON.parse(
    readFileSync(path.join(repositoryRoot, 'package.json'), 'utf8')
  )
  const coreManifest = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'packages/core/package.json'),
      'utf8'
    )
  )

  assert.equal(
    rootManifest.description,
    'Composable framework for canvas-based, visual, and domain-driven products.'
  )
  assert.equal(
    coreManifest.description,
    'Public composition core for canvas-based, visual, and domain-driven Asyra products'
  )
  for (const keyword of [
    'canvas-framework',
    'canvas-editor',
    'visual-editor',
    'whiteboard',
    'bim',
    'undo-redo'
  ]) {
    assert.ok(rootManifest.keywords.includes(keyword), keyword)
    assert.ok(coreManifest.keywords.includes(keyword), keyword)
  }

  assert.deepEqual(coreManifest.repository, {
    type: 'git',
    url: 'git+https://github.com/karote00/asyra.git',
    directory: 'packages/core'
  })
  assert.equal(coreManifest.homepage, 'https://asyra-framework.pages.dev')
})

test('every public Framework package identifies its repository location', () => {
  const packagesRoot = path.join(repositoryRoot, 'packages')

  for (const entry of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue
    }

    const manifestPath = path.join(packagesRoot, entry.name, 'package.json')

    if (!existsSync(manifestPath)) {
      continue
    }

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

    if (manifest.private === true) {
      continue
    }

    assert.deepEqual(
      manifest.repository,
      {
        type: 'git',
        url: 'git+https://github.com/karote00/asyra.git',
        directory: `packages/${entry.name}`
      },
      manifest.name
    )
    assert.equal(
      manifest.homepage,
      'https://asyra-framework.pages.dev',
      manifest.name
    )
  }
})

test('Asyra Design keeps build and test tooling out of production dependencies', () => {
  const manifest = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'apps/asyra-design/package.json'),
      'utf8'
    )
  )
  const developmentOnlyPackages = [
    '@testing-library/dom',
    '@testing-library/react',
    '@testing-library/user-event',
    '@types/node',
    'typescript'
  ]

  for (const packageName of developmentOnlyPackages) {
    assert.equal(manifest.dependencies?.[packageName], undefined, packageName)
    assert.equal(
      typeof manifest.devDependencies?.[packageName],
      'string',
      packageName
    )
  }

  for (const retiredPackage of ['@testing-library/jest-dom', '@types/jest']) {
    assert.equal(manifest.dependencies?.[retiredPackage], undefined)
    assert.equal(manifest.devDependencies?.[retiredPackage], undefined)
  }

  const retiredSetupPath = path.join(
    repositoryRoot,
    'apps/asyra-design/src/setupTests.ts'
  )

  assert.equal(existsSync(retiredSetupPath), false)
})
