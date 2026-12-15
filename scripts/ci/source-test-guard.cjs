/* eslint-disable @typescript-eslint/no-require-imports -- Synchronous Node preload inherited by PR workers. */
const fs = require('node:fs')
const { registerHooks, syncBuiltinESMExports } = require('node:module')
const path = require('node:path')
const { URL, fileURLToPath } = require('node:url')
const { forbiddenSource, browserSource } = require('./source-test-policy.cjs')
/* eslint-enable @typescript-eslint/no-require-imports */

const root = path.resolve(__dirname, '../..')

// An import hook cannot observe tests or compilers that read source as data.
function guardRead(target, method) {
  const original = target[method]

  target[method] = function (input, ...args) {
    if (
      typeof input === 'string' ||
      input instanceof URL ||
      Buffer.isBuffer(input)
    ) {
      const file = input instanceof URL ? fileURLToPath(input) : String(input)
      const relative = path.relative(root, path.resolve(file))

      if (
        /^(?:apps|sdk|tools|scripts|packages|fixtures|create-app)\//.test(
          relative
        ) &&
        browserSource(relative)
      ) {
        throw new Error('Forbidden source-test read - ' + relative)
      }
    }

    return original.call(this, input, ...args)
  }
}

for (const method of [
  'readFileSync',
  'readFile',
  'createReadStream',
  'openSync',
  'open'
]) {
  guardRead(fs, method)
}

for (const method of ['readFile', 'open']) {
  guardRead(fs.promises, method)
}

syncBuiltinESMExports()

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
