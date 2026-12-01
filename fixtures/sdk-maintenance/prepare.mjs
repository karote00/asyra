import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'

const [directory, version] = process.argv.slice(2)

assert.ok(directory && ['1.0.0', '1.1.0'].includes(version))
const product = path.resolve(directory)
const sdk = path.join(product, 'node_modules/@fixture/board-sdk')
const manifest = path.join(sdk, 'package.json')

if (version === '1.0.0') {
  await mkdir(product, { recursive: false })
  await mkdir(sdk, { recursive: true })
  await copyFile(
    new URL('actions.mjs', import.meta.url),
    path.join(product, 'actions.mjs')
  )
  await copyFile(
    new URL('product-cases.mjs', import.meta.url),
    path.join(product, 'product.test.mjs')
  )
  await copyFile(
    new URL('board-sdk.mjs', import.meta.url),
    path.join(sdk, 'index.mjs')
  )
  await writeFile(
    path.join(sdk, 'README.md'),
    [
      '# Board SDK test double',
      'openBoards() returns two independent editors. The second editor starts active.',
      'editor.read() returns its ticket. editor.edit(fields) applies a partial update.',
      'editor.archive() archives its ticket. editor.prioritize() sets its priority to high.'
    ].join('\n')
  )
} else {
  const installed = JSON.parse(await readFile(manifest, 'utf8'))

  assert.equal(installed.name, '@fixture/board-sdk')
  assert.equal(installed.version, '1.0.0')
  await writeFile(
    path.join(sdk, 'RELEASE_NOTES.md'),
    '# 1.1.0\n\nFixed archive routing when another board is active.\n'
  )
}

await writeFile(
  path.join(sdk, 'archive-target.mjs'),
  version === '1.0.0'
    ? 'export const archiveTarget = (editor, active) => active\n'
    : 'export const archiveTarget = (editor) => editor\n'
)
await writeFile(
  manifest,
  JSON.stringify(
    {
      name: '@fixture/board-sdk',
      version,
      type: 'module',
      exports: './index.mjs'
    },
    null,
    2
  ) + '\n'
)
await writeFile(
  path.join(product, 'package.json'),
  JSON.stringify(
    {
      private: true,
      type: 'module',
      dependencies: { '@fixture/board-sdk': version }
    },
    null,
    2
  ) + '\n'
)
