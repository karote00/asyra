import path from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'
import { releaseSdk } from '../../../scripts/release-sdk.mjs'

// Run the historical two-package case against the trial's loopback registry.
const [directory, mode, registry] = process.argv.slice(2)

if (new URL(registry).hostname !== '127.0.0.1') {
  throw new Error('Expected the loopback test registry')
}

releaseSdk(
  path.resolve(import.meta.dirname, '../../..'),
  ['joint', mode, '--registry', registry],
  directory
)
