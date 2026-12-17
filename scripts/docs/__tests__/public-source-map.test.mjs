import { serializeJson } from '../public-artifacts.mjs'
import assert from 'node:assert/strict'
import { publicSourceDigest } from '../public-source-digest.mjs'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { readPublicContentContract } from '../public-content-contract.mjs'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
)

test('public source map retains the current public inputs without API type analysis', async () => {
  const { pages } = await readPublicContentContract({ repositoryRoot })
  const raw = fs.readFileSync(
    path.join(repositoryRoot, 'docs/public/generated/source-map.json'),
    'utf8'
  )
  const sourceMap = JSON.parse(raw)

  assert.equal(raw, serializeJson(sourceMap))
  assert.equal(sourceMap.schemaVersion, 1)

  const hashFile = (file) =>
    publicSourceDigest(file, fs.readFileSync(path.join(repositoryRoot, file)))

  assert.deepEqual(
    sourceMap.pages.map((page) => page.id),
    pages.map((page) => page.id)
  )
  for (const page of pages) {
    const record = sourceMap.pages.find((record) => record.id === page.id)

    assert.equal(
      record.pageSha256,
      hashFile(`docs/public/${page.path}`),
      page.id
    )
    assert.deepEqual(
      record.sources.map((source) => source.path),
      page.sources,
      page.id
    )
    for (const source of record.sources) {
      assert.equal(source.sha256, hashFile(source.path), source.path)
    }
  }
})

test('public manifests ignore private CI commands but retain published entry order, dependencies and documented scripts', async () => {
  const file = 'packages/core/package.json'
  const manifest = {
    name: 'core',
    version: '1',
    scripts: { 'test:ci': 'a', 'test:local': 'local' },
    exports: { import: 'esm', default: 'js' }
  }

  const hash = (updates) =>
    publicSourceDigest(file, JSON.stringify({ ...manifest, ...updates }))

  assert.equal(
    hash({}),
    hash({
      scripts: { ...manifest.scripts, 'test:ci': 'b', 'test:e2e:ci': 'c' }
    })
  )
  assert.equal(
    hash({}),
    publicSourceDigest(file, JSON.stringify(manifest, null, 2))
  )
  for (const update of [
    { version: '2' },
    { dependencies: { other: '1' } },
    { types: 'a' },
    { license: 'MIT' },
    { exports: { default: 'js', import: 'esm' } },
    { scripts: { ...manifest.scripts, 'test:local': 'changed' } }
  ]) {
    assert.notEqual(hash({}), hash(update))
  }

  assert.notEqual(
    publicSourceDigest('x.json', '{}'),
    publicSourceDigest('x.json', '{ }')
  )
  assert.throws(() => publicSourceDigest('package.json', '{'))
})
