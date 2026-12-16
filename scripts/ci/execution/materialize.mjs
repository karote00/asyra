import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { safePath } from '../planning/paths.mjs'
import { blobId } from '../planning/trees.mjs'
import { dedicatedSource } from '../operations/boundary.mjs'

function admissible(file) {
  assert.ok(
    safePath(file) &&
      !dedicatedSource(file) &&
      !/(?:^|\/)\.gitignore$/.test(file) &&
      !/[*,]/.test(file),
    'Invalid material - ' + file
  )
}

export function snapshotReader(entries, read) {
  const objects = new Map()
  const fetched = []

  function bytes(file) {
    admissible(file)
    const row = entries[file]

    assert.ok(
      row &&
        ['100644', '100755'].includes(row.mode) &&
        /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(row.oid),
      'Missing object - ' + file
    )
    if (!objects.has(row.oid)) {
      const data = read(file)

      assert.ok(Buffer.isBuffer(data))
      assert.equal(
        blobId(data, row.oid.length),
        row.oid,
        'Wrong content - ' + file
      )
      if (row.size !== undefined) {
        assert.equal(data.length, row.size)
      }

      objects.set(row.oid, data)
      fetched.push({ file, oid: row.oid, bytes: data.length })
    }

    return objects.get(row.oid)
  }

  return { bytes, entries, fetched }
}

// Separate filesystem per contract. Only the temporary output directories
// survive as writable targets under the child permission policy.
export function isolatedTree({ op, source, parent }, execute) {
  const cwd = fs.mkdtempSync(path.join(parent, 'task-'))

  try {
    const writable = (op.scratch ?? []).map((dir) => {
      admissible(dir)
      assert.ok(dir === 'tmp' || dir.endsWith('/.artifacts/consumer-tests'))
      const target = path.join(cwd, dir)

      fs.mkdirSync(target, { recursive: true })

      return target
    })
    const files = new Set(op.inputs)

    for (const name of op.presence ?? []) {
      admissible(name)
      if (Object.hasOwn(source.entries, name)) {
        files.add(name)
      } else {
        assert.ok(
          op.folders?.includes(name),
          'Missing observed object - ' + name
        )
        fs.mkdirSync(path.join(cwd, name), { recursive: true })
      }
    }

    for (const file of files) {
      admissible(file)
      const output = path.join(cwd, file)

      assert.ok(
        !writable.some((dir) => output === dir || output.startsWith(dir + '/'))
      )
      fs.mkdirSync(path.dirname(output), { recursive: true })
      fs.writeFileSync(output, source.bytes(file), {
        flag: 'wx',
        mode: source.entries[file].mode === '100755' ? 0o555 : 0o444
      })
    }

    const env = {}

    if (op.fixtureLinks?.length) {
      assert.equal(writable.length, 1)
      const folder = fs.mkdtempSync(path.join(writable[0], 'links-'))

      for (const target of op.fixtureLinks) {
        admissible(target)
        fs.symlinkSync(target, path.join(folder, path.basename(target)))
      }

      env.TEST_LINK_DIRECTORY = folder
    }

    return execute({ cwd, writable, env })
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true })
  }
}
