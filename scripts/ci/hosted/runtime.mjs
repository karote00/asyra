import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { inventoryTree } from '../execution/artifacts.mjs'
import { packTree, openTree } from './archives.mjs'

// The locked parser installation owns these packages. Commands and the
// verifier need only the lock reader, never a second compiler installation.
const packages = ['argparse', 'js-yaml']

export function runtimeArchive(dir, installed) {
  const folder = path.join(dir, 'runtime')

  fs.mkdirSync(folder)
  for (const name of packages) {
    fs.cpSync(path.join(installed, name), path.join(folder, name), {
      recursive: true,
      verbatimSymlinks: true
    })
  }

  const tree = inventoryTree(folder)
  const checksum = packTree(folder, path.join(dir, 'runtime.zip'))

  return { tree, checksum }
}

export function restoreRuntime(dir, { tree, checksum }, target) {
  openTree(path.join(dir, 'runtime.zip'), target, checksum, tree)
  assert.deepEqual(fs.readdirSync(target).sort(), packages)
}
