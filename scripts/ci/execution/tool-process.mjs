import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import child from 'node:child_process'
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { isDeepStrictEqual } from 'node:util'

export function restrictBundler() {
  const root = process.env.TOOL_ROOT
  const load = createRequire(path.join(root, 'vite/package.json'))
  const version = load('esbuild/package.json').version
  const binary = load.resolve(
    '@esbuild/' + process.platform + '-' + process.arch + '/bin/esbuild'
  )

  assert.ok(binary.startsWith(root + '/'))
  const services = []
  const addons = []
  const blocked = []
  const spawn = child.spawn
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
    'spawnSync',
    'fork'
  ]) {
    child[method] = () => denied(method)
  }

  child.ChildProcess.prototype.spawn = function (options) {
    if (!launching || options.file !== binary) {
      return denied('ChildProcess')
    }

    launching = false

    return start.call(this, options)
  }

  child.spawn = (file, argv, options) => {
    if (
      services.length ||
      file !== binary ||
      !isDeepStrictEqual(argv, ['--service=' + version, '--ping']) ||
      !isDeepStrictEqual(options, {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'inherit'],
        cwd: process.cwd()
      })
    ) {
      return denied('spawn')
    }

    launching = true
    try {
      const proc = spawn(file, argv, options)

      services.push({ pid: proc.pid, tool: 'esbuild', version })

      return proc
    } finally {
      launching = false
    }
  }

  const dlopen = process.dlopen

  process.dlopen = function (module, filename, ...args) {
    const name = path.relative(root, fs.realpathSync(filename))

    if (
      !/^(?:@rollup\/rollup-|lightningcss-|@tailwindcss\/oxide-|fsevents\/|@img\/sharp-)[\w./-]+\.node$/.test(
        name
      )
    ) {
      return denied(name)
    }

    addons.push(name)

    return dlopen.call(this, module, filename, ...args)
  }

  syncBuiltinESMExports()

  return () => {
    assert.equal(
      blocked.length,
      0,
      'Unexpected tool launch - ' + blocked.join(',')
    )

    return { services, addons }
  }
}
