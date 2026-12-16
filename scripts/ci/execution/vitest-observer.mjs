import assert from 'node:assert/strict'
import fs from 'node:fs'
import child from 'node:child_process'
import path from 'node:path'
import { syncBuiltinESMExports } from 'node:module'

const modules = JSON.parse(process.env.TEST_MODULES)

assert.ok(
  process.permission &&
    process.permission.has('addon') === Boolean(modules.length) &&
    !['fs.read', 'fs.write', 'worker', 'child'].some((name) =>
      process.permission.has(name)
    )
)
const journal = process.env.TEST_JOURNAL
const write = fs.appendFileSync.bind(fs)

function record(row) {
  write(journal, JSON.stringify(row) + '\n')
}

record({ type: 'worker', pid: process.pid })
if (modules.length) {
  const root = fs.realpathSync(process.env.TOOL_ROOT)
  const resolve = fs.realpathSync
  const dlopen = process.dlopen
  const permitted = new Set(modules)

  process.dlopen = function (module, filename, ...args) {
    const absolute = resolve(filename)
    const file = path.relative(root, absolute)

    if (!permitted.has(file)) {
      record({ type: 'denied', method: 'dlopen' })
      throw new Error('Unregistered test module - ' + file)
    }

    const result = dlopen.call(this, module, absolute, ...args)

    record({ type: 'native', file })

    return result
  }
}

for (const method of [
  'exec',
  'execSync',
  'execFile',
  'execFileSync',
  'spawn',
  'spawnSync',
  'fork'
]) {
  child[method] = () => {
    record({ type: 'denied', method })
    throw new Error('Denied test effect - ' + method)
  }
}

for (const method of [
  'readFileSync',
  'readFile',
  'openSync',
  'open',
  'createReadStream',
  'writeFileSync',
  'writeFile'
]) {
  const fn = fs[method]

  fs[method] = function (...args) {
    try {
      return fn.apply(this, args)
    } catch (error) {
      if (error.code === 'ERR_ACCESS_DENIED') {
        record({ type: 'denied', method })
      }

      throw error
    }
  }
}

syncBuiltinESMExports()
process.on('validation:domain', (key, rows) => {
  if (!Array.isArray(rows) || !rows.length) {
    throw new Error('Invalid case parameters')
  }

  record({ type: 'domain', key, size: rows.length })
})
process.on('validation:environment', (environment) =>
  record({ type: 'environment', environment })
)
