import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import child from 'node:child_process'
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { isDeepStrictEqual } from 'node:util'

export function restrictBundler(test) {
  const root = process.env.TOOL_ROOT
  const load = createRequire(
    path.join(root, test ? 'vitest/package.json' : 'vite/package.json')
  )

  function serviceFor(owner) {
    const driver = owner === 'vite' ? load : createRequire(load.resolve(owner))
    const vite =
      owner === 'vite'
        ? load
        : createRequire(driver.resolve('vite/package.json'))
    const service = createRequire(vite.resolve('esbuild/package.json'))
    const version = service('./package.json').version
    const binary = service.resolve(
      '@esbuild/' + process.platform + '-' + process.arch + '/bin/esbuild'
    )

    assert.ok(binary.startsWith(root + '/'))

    return { owner, version, binary }
  }

  const permitted = (
    test ? test.services.map((row) => row.owner) : ['vite']
  ).map(serviceFor)
  const services = []
  const addons = []
  const blocked = []
  const workers = []
  const fork = child.fork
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
    if (!launching || options.file !== launching) {
      return denied('ChildProcess')
    }

    launching = false

    return start.call(this, options)
  }

  child.spawn = (file, argv, options) => {
    const { owner, version, binary } = permitted[services.length] ?? {}

    if (
      !binary ||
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

    launching = binary
    try {
      const proc = spawn(file, argv, options)

      services.push({ pid: proc.pid, owner, tool: 'esbuild', version })

      return proc
    } finally {
      launching = false
    }
  }

  if (test) {
    const entry = path.resolve(
      path.dirname(load.resolve('tinypool')),
      'entry/process.js'
    )

    child.fork = (file, args, options) => {
      if (
        workers.length ||
        file !== entry ||
        args?.length ||
        !options?.execArgv ||
        options.execArgv.length % 2 ||
        options.execArgv.some((arg, i) =>
          i % 2
            ? !['module', 'node', 'development', 'node-addons'].includes(arg)
            : arg !== '--conditions'
        ) ||
        options.env.NODE_OPTIONS ||
        options.execPath ||
        options.shell
      ) {
        return denied(
          'fork - ' + file + ' ' + JSON.stringify(options?.execArgv)
        )
      }

      launching = process.execPath
      try {
        const fd = Number(process.env.TEST_RECEIPT_FD)
        const supervised = process.env.TEST_SUPERVISED === '1'

        if (supervised) {
          assert.ok(Number.isInteger(fd) && fd > 2 && fs.fstatSync(fd).isFIFO())
        }

        const broker = Boolean(process.env.TEST_FIXTURE)

        assert.ok(!supervised || !broker)
        const proc = fork(file, [], {
          stdio:
            supervised || broker
              ? ['pipe', 'pipe', 'pipe', 'ipc', broker ? 4 : fd]
              : 'pipe',
          env: supervised
            ? { ...options.env, TEST_RECEIPT_FD: '4' }
            : options.env,
          execArgv: [...test.flags, ...options.execArgv]
        })

        workers.push(proc.pid)

        return proc
      } finally {
        launching = false
      }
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

    return { services, addons, ...(test ? { workers } : {}) }
  }
}
