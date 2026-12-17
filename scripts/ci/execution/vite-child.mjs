import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { restrictBundler } from './tool-process.mjs'

assert.ok(!process.permission?.has('child') && process.permission.has('addon'))
assert.ok(
  !['worker', 'fs.read', 'fs.write'].some((key) => process.permission.has(key))
)
const observe = restrictBundler()
const op = JSON.parse(fs.readFileSync(0, 'utf8'))
const configName = op.args[2] ?? 'vite.config.ts'

if (op.server) {
  assert.match(op.server, /^[a-z][a-z0-9-]+$/)
  assert.equal(configName, 'vite.' + op.server + '.config.ts')
} else {
  assert.match(configName, /^vite(?:\.build)?\.config\.ts$/)
}

assert.deepEqual(
  op.args,
  op.args.length === 1 ? ['build'] : ['build', '--config', configName]
)
const root = process.cwd()
const workspace = process.env.SOURCE_ROOT

assert.equal(path.relative(workspace, root), op.owner)
const tools = process.env.TOOL_ROOT
const { build } = await import(
  pathToFileURL(path.join(tools, 'vite/dist/node/index.js'))
)
const modules = new Set()
const outputs = []
let target
let configured = 0
const monitor = {
  name: 'inspect-bundle',
  enforce: 'post',

  configResolved(config) {
    configured++
    assert.equal(config.root, root)
    assert.equal(config.configFile, path.resolve(configName))
    assert.equal(config.command, 'build')
    assert.equal(config.mode, 'production')
    assert.equal(config.build.write, true)
    target = path.relative(
      path.resolve('dist'),
      path.resolve(config.build.outDir)
    )
    if (op.server) {
      assert.equal(target, op.server)
      assert.equal(config.build.ssr, op.server + '.ts')
      assert.ok(!config.publicDir)
    } else {
      assert.ok(['', 'frontend'].includes(target))
    }
  },

  moduleParsed(info) {
    const file = info.id.split('?')[0]

    if (!path.isAbsolute(file) || file.startsWith(tools + '/')) {
      return
    }

    modules.add(path.relative(workspace, file))
  },

  writeBundle(options, entries) {
    assert.equal(path.resolve(options.dir), path.resolve('dist', target))
    outputs.push(Object.keys(entries).sort())
  }
}

try {
  await build({
    configFile: path.resolve(configName),
    envDir: false,
    logLevel: 'error',
    plugins: [monitor]
  })
} catch (error) {
  throw new Error(
    [error.stack, error.cause?.message, error.resource].join(' - ')
  )
} finally {
  observe()
}

const report = {
  pid: process.pid,
  tools: [process.env.TOOL_KEY],
  ...observe(),
  configured,
  configName,
  target,
  modules: [...modules].sort(),
  outputs
}

fs.writeFileSync(3, JSON.stringify(report))
