import { syncBuiltinESMExports } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import child from 'node:child_process'

// The generated project fixture supplies a package manager double. Keep its
// log and exit semantics without granting the project any process permissions.
assert.ok(process.permission && !process.permission.has('child'))
const { name, target, log, status } = JSON.parse(process.env.MANAGER_FIXTURE)

delete process.env.MANAGER_FIXTURE
const write = fs.writeSync

function install(file, args, options) {
  write(3, JSON.stringify([file, args, options.cwd]) + '\n')
  assert.equal(file, name)
  assert.equal(options.cwd, target)
  assert.deepEqual(
    args,
    name === 'yarn' ? ['install', '--no-immutable'] : ['install']
  )
  if (status === 0) {
    fs.appendFileSync(log, JSON.stringify({ name, args, cwd: target }) + '\n')
    if (name === 'npm') {
      fs.writeFileSync(path.join(target, 'package-lock.json'), '{}\n')
    }
  }

  return { status }
}

child.spawnSync = install
child.execFileSync = (...args) => {
  if (install(...args).status !== 0) {
    throw new Error('Install failed')
  }
}

syncBuiltinESMExports()
