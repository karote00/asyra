import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { forbiddenSource } from './operations/checkout-boundary.mjs'

const root = path.resolve(import.meta.dirname, '../..')

export function nodeEntries(owner) {
  assert.match(
    owner,
    /^(?:apps|experiments|packages|sdk|tools)\/[a-z0-9][\w-]*$/
  )
  const files = readdirSync(path.join(root, owner, '__tests__'), {
    withFileTypes: true
  })
    .filter((row) => row.isFile() && row.name.endsWith('.test.mjs'))
    .map((row) => '__tests__/' + row.name)
    .filter((file) => !forbiddenSource(owner + '/' + file))
    .sort()

  assert.ok(files.length, 'No source tests for ' + owner)

  return files
}

if (import.meta.main) {
  assert.equal(process.argv.length, 2)
  const files = nodeEntries(path.relative(root, process.cwd()))

  execFileSync(process.execPath, ['--test', ...files], { stdio: 'inherit' })
}
