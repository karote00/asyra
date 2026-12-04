import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { readJson } from '../../../scripts/sdk-package.mjs'

export async function verifyReactProduct({
  root,
  product,
  registry,
  run,
  artifacts,
  designVersion
}) {
  const design = '@asyra/design'
  const canvas = '@asyra/sdk-components'
  const versions = Object.fromEntries(
    ['react', 'react-dom', 'vite'].map((name) => [
      name,
      readJson(path.join(root, 'node_modules', name, 'package.json')).version
    ])
  )

  await fs.writeFile(
    path.join(product, 'package.json'),
    JSON.stringify({
      name: 'release-trial',
      private: true,
      type: 'module',
      dependencies: {
        react: versions.react,
        'react-dom': versions['react-dom']
      },
      devDependencies: { vite: versions.vite }
    })
  )
  // Install the host toolchain separately so SDK tarballs must come from the trial registry.
  await run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      ...(process.env.SDK_HOST_NPM_CACHE
        ? ['--offline', '--cache', process.env.SDK_HOST_NPM_CACHE]
        : [])
    ],
    product
  )
  await run(
    'npm',
    [
      'install',
      '--save-exact',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--registry',
      registry.url,
      '--@asyra:registry=' + registry.url,
      design + '@' + designVersion
    ],
    product,
    { npm_config_cache: path.join(product, '.npm-cache') }
  )
  assert.deepEqual([...new Set(registry.downloads)].sort(), [design, canvas])
  await fs.copyFile(
    path.join(root, 'fixtures/canvas/first-board.html'),
    path.join(product, 'index.html')
  )
  const fixture = path.join(root, 'fixtures/canvas')

  await fs.copyFile(
    path.join(fixture, 'first-board.js'),
    path.join(product, 'main.js')
  )
  await fs.mkdir(path.join(product, 'examples'))
  await fs.copyFile(
    path.join(fixture, 'examples/DesignBoard.tsx'),
    path.join(product, 'examples/DesignBoard.tsx')
  )
  await fs.writeFile(
    path.join(product, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } })
  )
  await run('node', ['node_modules/vite/bin/vite.js', 'build'], product)

  return run('node', [
    'fixtures/canvas/verify-react-product.mjs',
    product,
    ...artifacts
  ])
}
