import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import child from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { pathToFileURL } from 'node:url'
import { restrictBundler } from './tool-process.mjs'

assert.ok(process.permission?.has('child') && process.permission.has('addon'))
assert.ok(
  !['worker', 'fs.read', 'fs.write'].some((key) => process.permission.has(key))
)
const op = JSON.parse(fs.readFileSync(0, 'utf8'))
const root = process.env.SOURCE_ROOT
const tools = process.env.TOOL_ROOT
const cwd = process.cwd()

assert.equal(path.relative(root, cwd), op.owner)
const execute = child.spawnSync
const observe = restrictBundler()
const compilers = []
let attempts = 0
let stage
const phases = [
  ['workspace', /^tmp\/sdk-build\/sdk-[a-zA-Z0-9_-]+\/workspace\.json$/],
  ['declarations', /^tmp\/sdk-types\/declarations-[a-zA-Z0-9_-]+\/emit\.json$/],
  ['package', /^tmp\/sdk-build\/sdk-[a-zA-Z0-9_-]+\/tsconfig\.json$/]
]

// The package builder invokes tsc synchronously. Permit only the three
// generated project files, under their own staging directory and in order.
child.execFileSync = (file, args, options) => {
  const [phase, pattern] = phases[attempts++] ?? []

  assert.ok(
    pattern && attempts === compilers.length + 1,
    'Unexpected editor launch'
  )
  assert.equal(file, process.execPath)
  assert.equal(args.length, phase === 'workspace' ? 4 : 3)
  const [tsc, mode, project] = args

  assert.equal(tsc, path.join(tools, 'typescript/bin/tsc'))
  assert.equal(mode, '-p')
  assert.equal(path.resolve(options.cwd ?? cwd), cwd)
  if (phase === 'workspace') {
    assert.equal(args[3], '--listFiles')
    assert.deepEqual(options, {
      cwd,
      stdio: ['ignore', 'pipe', 'inherit'],
      encoding: 'utf8'
    })
  } else {
    assert.equal(options.stdio, 'inherit')
    assert.ok(
      Object.keys(options).every((key) => ['cwd', 'stdio'].includes(key))
    )
  }

  assert.equal(fs.realpathSync(project), project)
  assert.match(path.relative(root, project), pattern)
  const dir = path.dirname(project)

  if (phase === 'workspace') {
    stage = dir
  }

  if (phase === 'package') {
    assert.equal(stage, dir)
  }

  const spec = JSON.parse(fs.readFileSync(project, 'utf8'))
  const workspace = phase === 'package' ? op.owner : op.editor.dir

  assert.equal(spec.extends, path.join(root, workspace, 'tsconfig.json'))
  const flags = [
    '--permission',
    '--allow-fs-read=' + root,
    '--allow-fs-read=' + tools
  ]

  if (phase === 'workspace') {
    assert.equal(spec.compilerOptions.noEmit, true)
    assert.ok(spec.include.includes(path.join(root, op.editor.entry)))
  } else {
    assert.ok(
      [dir, path.join(dir, 'compiled'), path.join(dir, 'dist')].includes(
        spec.compilerOptions.outDir
      )
    )
    flags.push('--allow-fs-write=' + dir)
  }

  if (phase === 'declarations') {
    assert.equal(spec.compilerOptions.emitDeclarationOnly, true)
    assert.deepEqual(
      spec.files.map((f) => path.relative(root, f)),
      op.editor.types
    )
  }

  const result = execute(
    process.execPath,
    [...flags, tsc, '-p', project, '--listFiles', '--listEmittedFiles'],
    {
      cwd,
      env: { TZ: 'UTC', LANG: 'C', CI: 'true' },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024
    }
  )

  if (result.error) {
    throw result.error
  }

  assert.equal(
    result.status,
    0,
    phase + ' - ' + (result.stderr + result.stdout).slice(0, 1900)
  )
  const files = []
  const writes = []

  for (const line of result.stdout.trim().split(/\r?\n/)) {
    if (line.startsWith('TSFILE: ')) {
      writes.push(path.relative(dir, line.slice(8)))
    } else {
      assert.ok(path.isAbsolute(line), line)
      if (
        line.startsWith(tools + '/') ||
        line.startsWith(stage + '/') ||
        line.startsWith(dir + '/')
      ) {
        continue
      }

      files.push(path.relative(root, line))
    }
  }

  compilers.push({
    phase,
    pid: result.pid,
    files: files.sort(),
    writes: writes.sort()
  })

  return result.stdout
}

const copy = fs.promises.copyFile
const hosts = []

fs.promises.copyFile = async function (from, to, ...flags) {
  await copy(from, to, ...flags)
  if (path.basename(to) === 'workspace-host.js') {
    assert.equal(to, path.join(stage, 'dist', 'workspace-host.js'))
    hosts.push(createHash('sha256').update(fs.readFileSync(to)).digest('hex'))
  }
}

syncBuiltinESMExports()
try {
  await import(pathToFileURL(path.join(cwd, 'build.mjs')))
} finally {
  observe()
}

assert.equal(
  attempts,
  compilers.length,
  'Unexpected or incomplete compiler invocation'
)
assert.deepEqual(hosts, [op.editor.host])
assert.equal(fs.readdirSync(path.join(root, 'tmp/sdk-build')).length, 0)
assert.equal(fs.readdirSync(path.join(root, 'tmp/sdk-types')).length, 0)
fs.writeFileSync(
  3,
  JSON.stringify({
    pid: process.pid,
    tools: [process.env.TOOL_KEY],
    ...observe(),
    copiedHost: hosts[0],
    compilers
  })
)
