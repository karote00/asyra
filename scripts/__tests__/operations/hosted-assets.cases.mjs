import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { testFolder } from './worker-fixture.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { inventoryTree } from '../../ci/execution/artifacts.mjs'
import { packTree, openTree, checksum } from '../../ci/hosted/archives.mjs'

test('archive delivery verifies bytes before materialization and checks executable bits, links and file hashes after restore', (t) => {
  const tmp = testFolder(t)
  const src = path.join(tmp, 'src')

  fs.mkdirSync(path.join(src, 'mod'), { recursive: true })
  fs.mkdirSync(path.join(src, '.bin'))
  fs.writeFileSync(path.join(src, 'mod', 'run'), 'entry', { mode: 0o755 })
  fs.symlinkSync('../mod/run', path.join(src, '.bin', 'run'))
  const dest = path.join(tmp, 'install.zip')
  const tree = inventoryTree(src)
  const sum = packTree(src, dest)
  const out = path.join(tmp, 'dest')

  assert.throws(() => openTree(dest, out, digest(42), tree))
  assert.ok(!fs.existsSync(out))
  openTree(dest, out, sum, tree)
  assert.deepEqual(inventoryTree(out), tree)
  assert.equal(fs.readFileSync(path.join(out, '.bin/run'), 'utf8'), 'entry')
  assert.throws(() => openTree(dest, out, sum, tree))
  assert.throws(() =>
    openTree(dest, path.join(tmp, 'wrong'), sum, { ...tree, digest: digest(1) })
  )
  fs.appendFileSync(dest, 'extra')
  assert.throws(() => openTree(dest, path.join(tmp, 'wrong2'), sum, tree))
})
test('malformed archives cannot escape the destination through a path, link or a duplicate entry', (t) => {
  const tmp = testFolder(t)

  for (const [i, name] of [
    '../escaped',
    'link/child',
    'file',
    '..\\escaped',
    'nested/.git/config'
  ].entries()) {
    const file = path.join(tmp, i + '.zip')

    execFileSync(
      'python3',
      [
        '-B',
        '-c',
        `import zipfile,sys
with zipfile.ZipFile(sys.argv[1],'w') as z:
    link=zipfile.ZipInfo('link')
    link.external_attr=0o120777<<16
    z.writestr('file','valid')
    z.writestr(link, 'file')
    z.writestr(sys.argv[2],'escape')`,
        file,
        name
      ],
      { stdio: 'pipe' }
    )
    const output = path.join(tmp, String(i))

    assert.throws(
      () => openTree(file, output, checksum(file), {}),
      /Invalid archive/
    )
    assert.equal(fs.existsSync(path.join(tmp, 'escaped')), false)
  }
})
