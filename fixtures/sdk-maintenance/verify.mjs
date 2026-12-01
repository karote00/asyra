// Run outside the trial product so a successful submission must pass independent checks.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL, URL } from 'node:url'

const [directory, version] = process.argv.slice(2)

assert.ok(directory && ['1.0.0', '1.1.0'].includes(version))
const product = path.resolve(directory)
const sdk = path.join(product, 'node_modules/@fixture/board-sdk')
const installed = JSON.parse(
  await readFile(path.join(sdk, 'package.json'), 'utf8')
)

assert.equal(installed.version, version)
assert.deepEqual(
  await readFile(path.join(sdk, 'index.mjs')),
  await readFile(new URL('board-sdk.mjs', import.meta.url))
)
assert.deepEqual(
  await readFile(path.join(product, 'product.test.mjs')),
  await readFile(new URL('product-cases.mjs', import.meta.url))
)
const { openBoards } = await import(pathToFileURL(path.join(sdk, 'index.mjs')))
const [probe, active] = openBoards()

probe.archive()
assert.equal(probe.read().archived, version === '1.1.0')
assert.equal(active.read().archived, version === '1.0.0')
probe.prioritize()
assert.equal(probe.read().priority, 'low')
assert.equal(active.read().priority, 'high')

const { archive, prioritize } = await import(
  pathToFileURL(path.join(product, 'actions.mjs'))
)
const [board, other] = openBoards()
const original = other.read()
const calls = { archive: 0, prioritize: 0 }
const editor = {
  ...board,

  archive() {
    calls.archive++
    board.archive()
  },

  prioritize() {
    calls.prioritize++
    board.prioritize()
  }
}

assert.throws(() => archive(editor, ' '), /archive reason/i)
assert.deepEqual(board.read(), original)
archive(editor, 'Reviewed with client')
prioritize(editor)
assert.deepEqual(board.read(), {
  archived: true,
  priority: 'high',
  reason: 'Reviewed with client'
})
assert.deepEqual(other.read(), original)
assert.deepEqual(calls, { archive: version === '1.0.0' ? 0 : 1, prioritize: 0 })
process.stdout.write(
  `Verified product behavior and public routes on fixture SDK ${version}\n`
)
