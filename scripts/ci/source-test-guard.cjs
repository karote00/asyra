/* eslint-disable @typescript-eslint/no-require-imports -- Synchronous Node preload inherited by PR workers. */
const { registerHooks } = require('node:module')
const path = require('node:path')
const { fileURLToPath } = require('node:url')
const { forbiddenSource } = require('./source-test-policy.cjs')
/* eslint-enable @typescript-eslint/no-require-imports */

const root = path.resolve(__dirname, '../..')

function check(file) {
  const relative = path.relative(root, file)

  if (forbiddenSource(relative)) {
    throw new Error('Forbidden source-test execution - ' + relative)
  }
}

// Vitest transforms modules itself. Reject explicit selectors before the
// runner can consume them, even if a wrapper constructed the arguments.
const entry = process.argv[1]

if (
  entry &&
  /(?:vitest[\\/](?:vitest\.mjs|dist[\\/]cli\.js)|[\\/]vitest)$/.test(entry)
) {
  for (const arg of process.argv.slice(2)) {
    if (!arg.startsWith('-')) {
      check(path.resolve(arg))
    }
  }
}

registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith('file:')) {
      check(fileURLToPath(url))
    }

    return nextLoad(url, context)
  }
})
