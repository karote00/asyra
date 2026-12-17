import fs from 'node:fs'
import assert from 'node:assert/strict'
import { fileURLToPath, URL } from 'node:url'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { inventoryTree } from '../execution/artifacts.mjs'

const archive = fileURLToPath(new URL('./archive.py', import.meta.url))

export function checksum(file) {
  assert.ok(fs.lstatSync(file).isFile())
  const hash = createHash('sha256')
  const buffer = Buffer.alloc(1024 * 1024)
  const fd = fs.openSync(file, 'r')

  try {
    for (;;) {
      const n = fs.readSync(fd, buffer)

      if (!n) {
        return hash.digest('hex')
      }

      hash.update(buffer.subarray(0, n))
    }
  } finally {
    fs.closeSync(fd)
  }
}

function transfer(mode, folder, file) {
  execFileSync('python3', ['-IB', archive, mode, folder, file], {
    stdio: 'pipe'
  })
}

export function packTree(folder, file) {
  transfer('pack', folder, file)

  return checksum(file)
}

export function openTree(file, folder, expected, tree) {
  assert.equal(checksum(file), expected, 'Invalid archive checksum')
  fs.mkdirSync(folder)
  try {
    transfer('unpack', folder, file)
    const result = inventoryTree(folder)

    assert.deepEqual(result, tree)

    return result
  } catch (error) {
    fs.rmSync(folder, { recursive: true, force: true })
    throw new Error('Invalid archive', { cause: error })
  }
}
