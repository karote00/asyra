import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { publicSourceDigest } from '../../docs/public-source-digest.mjs'

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

test('2193 - a focused utility install declares its lodash type provider', () => {
  const manifest = read('packages/utils/package.json')

  const files = [
    'packages/utils/src/propsManager/value-equality.ts',
    'packages/utils/src/setter.ts'
  ]

  if (
    files.some((file) =>
      /from ['"]lodash['"]/.test(fs.readFileSync(file, 'utf8'))
    )
  ) {
    assert.ok(manifest.dependencies?.lodash)
    assert.ok(manifest.devDependencies['@types/lodash'])
  }
})

for (const [page, file] of [
  ['reference/packages/utils', 'packages/utils/package.json'],
  ['reference/support-release', 'package.json']
]) {
  test(
    '2194 and 2210 - the public reference tracks its manifest - ' + page,
    () => {
      const { pages } = read('docs/public/generated/source-map.json')
      const sources = pages.find((p) => p.id === page).sources
      const material = sources.find((s) => s.path === file)
      const content = fs.readFileSync(file)

      assert.equal(material.sha256, publicSourceDigest(file, content))
      const edit = JSON.parse(content)

      edit.description = 'Changed package description'
      assert.notEqual(
        material.sha256,
        publicSourceDigest(file, JSON.stringify(edit))
      )
    }
  )
}
