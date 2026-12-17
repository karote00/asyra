import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { digest } from '../planning/identity.mjs'
import { safePath } from '../planning/paths.mjs'

export function externalPackage(file, modules, tools) {
  const name = path.basename(file)
  const pkg = /^([a-z0-9-]+)-[a-f0-9]{16}$/.exec(name)?.[1]

  assert.ok(pkg && tools.includes(pkg), 'Unknown external - ' + name)
  const expected = path.join(modules, pkg)

  assert.equal(fs.realpathSync(file), expected)
  assert.equal(
    path.resolve(path.dirname(file), fs.readlinkSync(file)),
    expected
  )

  return expected
}

export function inventoryTree(folder, { localNext } = {}) {
  const root = fs.realpathSync(folder)

  assert.ok(fs.lstatSync(folder).isDirectory(), 'Invalid artifact directory')
  const rows = []
  let bytes = 0

  function visit(name) {
    const dir = path.join(root, name)

    for (const member of fs.readdirSync(dir).sort()) {
      const relative = path.join(name, member)

      assert.ok(safePath(relative), 'Invalid artifact member')
      const file = path.join(root, relative)
      const info = fs.lstatSync(file)

      if (info.isSymbolicLink()) {
        const link = fs.readlinkSync(file)

        if (localNext && name === 'node_modules') {
          const target = externalPackage(
            file,
            localNext.modules,
            localNext.dependencies
          )

          assert.ok(!path.isAbsolute(link))
          const result = inventoryTree(target)

          rows.push([relative, 'external', link, result])
          bytes += result.bytes
          continue
        }

        assert.ok(
          !path.isAbsolute(link) &&
            safePath(path.relative(root, path.resolve(dir, link))) &&
            safePath(path.relative(root, fs.realpathSync(file))),
          'Uncontained link'
        )
        rows.push([relative, 'link', link])
      } else if (info.isDirectory()) {
        // Next's development server writes a separate mutable product here.
        if (localNext && relative === 'dev') {
          continue
        }

        rows.push([relative, 'directory'])
        visit(relative)
      } else {
        assert.ok(info.isFile() && info.nlink === 1, 'Invalid artifact entry')
        rows.push([
          relative,
          'file',
          info.mode & 0o111,
          createHash('sha256').update(fs.readFileSync(file)).digest('hex')
        ])
        bytes += info.size
      }
    }
  }

  visit('')
  assert.ok(bytes > 0, 'Empty artifact')

  return { digest: digest(rows), bytes, members: rows.length }
}
