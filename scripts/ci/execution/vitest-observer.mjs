import assert from 'node:assert/strict'
import fs from 'node:fs'
import child from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'

assert.ok(
  process.permission &&
    !['fs.read', 'fs.write', 'addon', 'worker', 'child'].some((name) =>
      process.permission.has(name)
    )
)
const journal = process.env.TEST_JOURNAL
const write = fs.appendFileSync.bind(fs)

function record(row) {
  write(journal, JSON.stringify(row) + '\n')
}

record({ type: 'worker', pid: process.pid })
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
