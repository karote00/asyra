import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import child from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { isDeepStrictEqual } from 'node:util'

const platform =
  process.platform +
  '-' +
  process.arch +
  (process.platform === 'linux' ? '-gnu' : '')
export const binding =
  '@rolldown/binding-' + platform + '/rolldown-binding.' + platform + '.node'
const lightning =
  'lightningcss-' + platform + '/lightningcss.' + platform + '.node'
export const cssBindings = [
  lightning,
  'vite/node_modules/' + lightning,
  '@tailwindcss/node/node_modules/' + lightning,
  '@tailwindcss/oxide-' + platform + '/tailwindcss-oxide.' + platform + '.node'
]
export const viteBindings = [
  binding,
  ...(process.platform === 'darwin' ? ['fsevents/fsevents.node'] : [])
]
const allowed = new Set([...viteBindings, ...cssBindings])

export function verifyBindings(addons) {
  assert.ok(
    Array.isArray(addons) && addons.includes(binding),
    'Missing Rolldown binding'
  )
  for (const file of addons) {
    assert.ok(allowed.has(file), 'Unexpected bundler module - ' + file)
  }
}

export function restrictBundler(test) {
  const root = process.env.TOOL_ROOT
  const addons = []
  const blocked = []
  const workers = []
  let watchdog
  const fork = child.fork
  const start = child.ChildProcess.prototype.spawn
  let launching = false

  function denied(method) {
    blocked.push(method)
    throw new Error('Unexpected tool launch - ' + method)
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
    child[method] = () => denied(method)
  }

  child.ChildProcess.prototype.spawn = function (options) {
    if (!launching || options.file !== process.execPath) {
      return denied('ChildProcess')
    }

    launching = false

    return start.call(this, options)
  }

  if (test) {
    const base = path.join(root, 'vitest')
    const entry = path.join(base, 'dist/workers/forks.js')
    const cleanup = path.join(base, 'dist/workers/watchdog.js')
    const prefix = [
      '--experimental-import-meta-resolve',
      '--require',
      path.join(base, 'suppress-warnings.cjs')
    ]

    function launch(file, options) {
      launching = true
      try {
        return fork(file, [], options)
      } finally {
        launching = false
      }
    }

    child.fork = (file, args, options) => {
      if (
        !isDeepStrictEqual(args, []) ||
        !Array.isArray(options?.execArgv) ||
        options.env?.NODE_OPTIONS ||
        options.execPath ||
        options.shell
      ) {
        return denied('fork')
      }

      if (
        file === cleanup &&
        workers.length === 1 &&
        !watchdog &&
        options.execArgv.length === 0 &&
        isDeepStrictEqual(options.stdio, ['ignore', 'ignore', 'ignore', 'ipc'])
      ) {
        const proc = launch(file, {
          stdio: options.stdio,
          env: {},
          execArgv: ['--permission', '--allow-fs-read=' + base]
        })

        watchdog = proc.pid

        return proc
      }

      const flags = options.execArgv
      const conditions = flags.slice(prefix.length)

      if (
        workers.length ||
        file !== entry ||
        options.serialization !== 'advanced' ||
        options.stdio !== 'pipe' ||
        !isDeepStrictEqual(flags.slice(0, prefix.length), prefix) ||
        conditions.length % 2 ||
        conditions.some((arg, i) =>
          i % 2
            ? !['module', 'node', 'development', 'node-addons'].includes(arg)
            : arg !== '--conditions'
        )
      ) {
        return denied('fork - ' + file + ' ' + JSON.stringify(flags))
      }

      const fd = Number(process.env.TEST_RECEIPT_FD)
      const supervised = process.env.TEST_SUPERVISED === '1'

      if (supervised) {
        assert.ok(Number.isInteger(fd) && fd > 2 && fs.fstatSync(fd).isFIFO())
      }

      const broker = Boolean(process.env.TEST_FIXTURE)

      assert.ok(!supervised || !broker)
      const proc = launch(file, {
        serialization: 'advanced',
        stdio:
          supervised || broker
            ? ['pipe', 'pipe', 'pipe', 'ipc', broker ? 4 : fd]
            : 'pipe',
        env: supervised
          ? { ...options.env, TEST_RECEIPT_FD: '4' }
          : options.env,
        execArgv: [...test.flags, ...flags]
      })

      workers.push(proc.pid)

      return proc
    }
  }

  const dlopen = process.dlopen

  process.dlopen = function (module, filename, ...args) {
    const absolute = fs.realpathSync(filename)
    const name = path.relative(root, absolute)

    if (!allowed.has(name)) {
      return denied(name)
    }

    const result = dlopen.call(this, module, absolute, ...args)

    addons.push(name)

    return result
  }

  syncBuiltinESMExports()

  return () => {
    assert.equal(
      blocked.length,
      0,
      'Unexpected tool launch - ' + blocked.join(',')
    )

    return { addons, ...(test ? { workers, watchdog } : {}) }
  }
}
