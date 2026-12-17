import { exchange } from './exchange.mjs'
import { guardProbe } from './node-probes.mjs'
import { syncBuiltinESMExports } from 'node:module'
import assert from 'node:assert/strict'
assert.ok(
  process.permission &&
    ['child', 'worker', 'fs.read', 'fs.write'].every(
      (key) => !process.permission.has(key)
    )
)
guardProbe(
  (type) => {
    if (type !== 'probe') {
      exchange({ method: 'denied' })
    }
  },
  ['evaluation']
)
syncBuiltinESMExports()
