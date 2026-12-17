import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import child from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { promisify } from 'node:util'
import { exchange } from './exchange.mjs'

const type = process.env.TEST_FIXTURE

function request(payload) {
  const answer = exchange(payload)

  assert.ok(!answer.denied, 'Unexpected fixture request')

  return answer
}

if (type === 'source-git') {
  child.execFileSync = (file, args, options) => {
    assert.equal(file, 'git')
    assert.deepEqual(Object.keys(options).sort(), ['cwd', 'encoding'])
    assert.equal(options.encoding, 'utf8')

    return request({ method: 'git', args, cwd: options.cwd }).stdout
  }

  child.execFile[promisify.custom] = async (file, args, options) => {
    assert.equal(file, 'git')
    assert.equal(options.encoding, 'utf8')
    assert.equal(options.env.GIT_OPTIONAL_LOCKS, '0')
    const answer = request({ method: 'git', args, cwd: options.cwd })

    if (answer.missing) {
      throw Object.assign(new Error('Missing directory'), { code: 'ENOENT' })
    }

    return answer
  }
} else if (type === 'sqlite-interruption') {
  child.spawnSync = (file, args, options) => {
    assert.equal(file, process.execPath)
    assert.deepEqual(options, { encoding: 'utf8', timeout: 10000 })

    return request({ method: 'sqlite', args })
  }
} else {
  assert.ok(['record-storage', 'room-storage'].includes(type))
  const open = fs.promises.open

  fs.promises.open = async (file, ...args) => {
    const handle = await open(file, ...args)

    handle.sync = async () => {
      const info = await handle.stat({ bigint: true })

      request({
        method: 'sync',
        file: path.relative(process.cwd(), file),
        device: String(info.dev),
        inode: String(info.ino),
        size: String(info.size)
      })
    }

    return handle
  }
}

syncBuiltinESMExports()
