import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'

// Node disables FileHandle.sync in permission mode. Perform the real
// operation in the broker on the same inode in the private recording root.
export function syncRecording(
  { method, file, device, inode, size },
  root = process.cwd()
) {
  assert.equal(method, 'sync')
  assert.match(
    file,
    /^tmp\/public-activity-test-[a-zA-Z0-9]{6}\/[a-f0-9-]{36}\.jsonl$/
  )

  return syncPrivateFile({ file, device, inode, size }, root)
}

export function syncPrivateFile(
  { file, device, inode, size },
  root,
  directory = false
) {
  const target = path.join(root, file)

  assert.ok(target.startsWith(root + path.sep))

  assert.equal(fs.realpathSync(target), target)
  const flags =
    (directory
      ? fs.constants.O_RDONLY | fs.constants.O_DIRECTORY
      : fs.constants.O_RDWR) |
    fs.constants.O_NOFOLLOW |
    fs.constants.O_NONBLOCK
  const handle = fs.openSync(target, flags)

  try {
    const info = fs.fstatSync(handle, { bigint: true })

    if (directory) {
      assert.ok(info.isDirectory())
    } else {
      assert.ok(info.isFile() && info.nlink === 1n && info.size > 0n)
    }

    assert.equal(String(info.dev), device)
    assert.equal(String(info.ino), inode)
    assert.equal(String(info.size), size)
    fs.fsyncSync(handle)

    return { event: { probe: 'record-sync', pid: process.pid, status: 0 } }
  } finally {
    fs.closeSync(handle)
  }
}
