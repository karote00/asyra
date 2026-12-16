import child from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import { isMainThread } from 'node:worker_threads'
const root = path.dirname(import.meta.dirname)
const compiler = 'node_modules/typescript/bin/tsc'
const cli = 'node_modules/next/dist/bin/next'
const worker = 'node_modules/next/dist/compiled/jest-worker/processChild.js'
const program = path.relative(root, path.resolve(process.argv[1] ?? ''))
const pid = process.pid

function record(type, properties) {
  fs.appendFileSync(
    path.join(import.meta.dirname, pid + '.ndjson'),
    JSON.stringify({ pid, type, ...properties }) + '\n'
  )
}

function reject(command) {
  record('denied', { command })
  throw new Error('Unplanned site command - ' + command)
}

function command(file, args) {
  if (file === compiler) {
    const config = path.resolve('tsconfig.json')
    const info = path.resolve('dist/cache/.tsbuildinfo')

    const matches = (...expected) =>
      JSON.stringify(expected) === JSON.stringify(args)

    if (matches('--showConfig', '--project', config, '--pretty', 'false')) {
      return 'config'
    }

    if (
      matches(
        '--project',
        config,
        '--noEmit',
        '--declarationMap',
        'false',
        '--emitDeclarationOnly',
        'false',
        '--tsBuildInfoFile',
        info
      )
    ) {
      return 'check'
    }
  }

  if (file === worker && !args.length) {
    return 'worker'
  }
}

if (isMainThread) {
  const task = command(program, process.argv.slice(2))

  record('start', { program, task, parent: process.ppid })
  if (
    !process.permission ||
    !process.permission.has('child') ||
    ['fs.read', 'fs.write'].some((name) => process.permission.has(name))
  ) {
    reject('permissions')
  }

  if (
    !task &&
    program !== cli &&
    !/^apps\/[a-z0-9-]+\/dist\/build\/chunks\/pool_entry-\[turbopack-node\]_transforms_postcss_ts_[\w.-]+\.js$/.test(
      program
    )
  ) {
    reject(program)
  }
}

const settings = process.env.NODE_OPTIONS
const launch = child.ChildProcess.prototype.spawn

child.ChildProcess.prototype.spawn = function (options) {
  const [file, ...args] = options.args

  if (
    file !== process.execPath ||
    options.file !== file ||
    !args.length ||
    !command(path.relative(root, args[0]), args.slice(1)) ||
    !options.envPairs?.some(
      (line) =>
        line.startsWith('NODE_OPTIONS=') && line.includes(import.meta.filename)
    )
  ) {
    return reject([options.file, ...args].join(' '))
  }

  // Next serializes repeated options into one value for forked workers.
  // Preserve the original bounded write destinations on every launch.
  options.envPairs = options.envPairs.map((line) =>
    line.startsWith('NODE_OPTIONS=') ? 'NODE_OPTIONS=' + settings : line
  )
  const result = launch.call(this, options)

  record('launch', { worker: this.pid })

  return result
}

for (const name of ['exec', 'execSync', 'execFileSync', 'spawnSync']) {
  child[name] = (cmd, args) =>
    reject(
      name + ' ' + cmd + ' ' + JSON.stringify(Array.isArray(args) ? args : [])
    )
}

// Next probes enclosing workspaces even after finding the project root.
// Treat only those parent markers as absent at this filesystem boundary.
const markers = new Set([
  'pnpm-workspace.yaml',
  'lerna.json',
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
  '.git'
])

function parentMarker(file) {
  if (typeof file !== 'string' || !markers.has(path.basename(file))) {
    return false
  }

  const directory = path.dirname(path.resolve(file))

  return (
    root.startsWith(directory + path.sep) || directory === path.parse(root).root
  )
}

const exists = fs.existsSync
const stat = fs.statSync

fs.existsSync = (file) => !parentMarker(file) && exists(file)
fs.statSync = (file, options) => {
  if (options?.throwIfNoEntry === false && parentMarker(file)) {
    return undefined
  }

  return stat(file, options)
}

syncBuiltinESMExports()

if (program === compiler) {
  const reads = new Set()
  const read = fs.readFileSync

  fs.readFileSync = (file, ...args) => {
    const content = read(file, ...args)

    if (typeof file === 'string') {
      const name = path.relative(root, path.resolve(file))

      if (name.startsWith('apps/')) {
        reads.add(name)
      }
    }

    return content
  }

  const task = command(program, process.argv.slice(2))
  let stdout = ''

  if (task === 'config') {
    const output = process.stdout.write

    process.stdout.write = function (chunk, ...args) {
      stdout += chunk

      return output.call(this, chunk, ...args)
    }
  }

  process.on('exit', (code) => {
    if (code !== 0) {
      return reject('failed compiler')
    }

    const files =
      task === 'config'
        ? JSON.parse(stdout).files.map((file) =>
            path.relative(root, path.resolve(file))
          )
        : [...reads]

    record('diagnostics', { task, files: files.sort() })
  })
}
