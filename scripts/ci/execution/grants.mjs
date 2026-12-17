import { viteBindings } from './tool-process.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const tools = new WeakMap()

export function admit(resource, dependencies) {
  tools.set(Object.freeze(resource), dependencies)
}

export function linkPackages(area) {
  const { cwd } = area
  const target = path.join(cwd, 'node_modules')

  fs.mkdirSync(target, { recursive: true })
  for (const [name, dir] of area.packages) {
    assert.match(name, /^@asyra\/[a-z0-9-]+$/)
    const link = path.join(target, name)
    const scope = path.dirname(link)

    if (!fs.existsSync(scope)) {
      fs.mkdirSync(scope)
    }

    assert.ok(!fs.lstatSync(scope).isSymbolicLink())
    fs.symlinkSync(path.join(cwd, dir), link, 'dir')
  }
}

export function checkTool(op, resource) {
  const names = op.tools
  const dependencies = tools.get(resource)

  assert.ok(
    dependencies && names.every((name) => Object.hasOwn(dependencies, name)),
    'Missing verified tools'
  )
}

export function toolGrants(op, resource, area, options) {
  checkTool(op, resource)
  const { env, cwd } = area
  const root = resource.path

  assert.ok(path.isAbsolute(root) && !/[*,]/.test(root))
  const target = path.join(cwd, 'node_modules')

  if (area.packages) {
    fs.mkdirSync(target)
    for (const name of fs.readdirSync(root)) {
      fs.symlinkSync(path.join(root, name), path.join(target, name))
    }

    linkPackages(area)
  } else {
    fs.symlinkSync(root, target, 'dir')
  }

  options.push('--allow-fs-read=' + root)
  env.TOOL_ROOT = root
  env.TOOL_KEY = resource.key
  const ts = path.join(root, 'typescript/lib/typescript.js')

  if (fs.existsSync(ts)) {
    const probe = ts.replace(/\w/g, (c) =>
      c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()
    )

    assert.ok(
      !fs.existsSync(probe) ||
        (fs.statSync(ts).ino === fs.statSync(probe).ino &&
          fs.statSync(ts).dev === fs.statSync(probe).dev),
      'Invalid case probe'
    )
    env.TOOL_CASE_PROBE = probe
    options.push('--allow-fs-read=' + probe)
  }
}

export function nodeGrants(op, resource, area, options) {
  toolGrants(op, resource, area, options)
  const { env } = area
  const names = op.tools

  if (op.aliases) {
    assert.ok(names.includes('typescript'))
    for (const file of Object.values(op.aliases)) {
      assert.ok(op.inputs.includes(file))
    }

    env.TOOL_COMPILER = JSON.stringify({
      files: op.inputs,
      scratch: op.scratch,
      aliases: op.aliases
    })
  }

  const { addons, worker } = permissions(names, op.thread)

  options.push(...runtimeReadFlags(names))

  if (addons.length) {
    options.push('--allow-addons')
    env.TOOL_ADDONS = JSON.stringify(addons)
  }

  if (worker) {
    options.push('--allow-worker')
    assert.ok(
      op.thread?.tool === worker &&
        /^[0-9a-f]{64}$/.test(op.thread.program) &&
        Number.isSafeInteger(op.thread.count) &&
        op.thread.count > 0,
      'Missing thread contract'
    )
    env.TOOL_WORKER = JSON.stringify(op.thread)
  }
}

// The Linux loaders choose a libc binding and Vite probes for a WSL host.
// Never grant a parent directory, a process tree or a command to run ldd.
export function permissions(names = [], thread, platform = process.platform) {
  const runtimeFiles = {}

  if (platform === 'linux') {
    if (names.includes('vite') || names.includes('vitest')) {
      runtimeFiles['/usr/bin/ldd'] = 'read'
      runtimeFiles['/proc/version'] = 'read'
      runtimeFiles['/proc/sys/fs/binfmt_misc/WSLInterop'] = 'probe'
      runtimeFiles['/run/WSL'] = 'probe'
    }

    if (names.includes('sharp') || names.includes('@tailwindcss/vite')) {
      runtimeFiles['/proc/self/exe'] = 'read'
      runtimeFiles['/usr/bin/ldd'] = 'read'
    }
  }

  const addons = []

  if (names.includes('sharp')) {
    addons.push('@img/sharp-')
  }

  if (names.includes('vitest')) {
    addons.push(...viteBindings)
  }

  let worker = null

  if (names.includes('@visioncortex/vtracer')) {
    worker = '@visioncortex/vtracer'
  } else if (
    thread?.tool === 'eslint-plugin-prettier' &&
    names.includes(thread.tool)
  ) {
    worker = thread.tool
  }

  return { addons, worker, runtimeFiles }
}

export function runtimeReadFlags(names, platform = process.platform) {
  const { runtimeFiles } = permissions(names, undefined, platform)

  return Object.keys(runtimeFiles).map((file) => {
    // Node expands an existing directory grant recursively.
    const entry = fs.statSync(file, { throwIfNoEntry: false })

    assert.ok(
      !entry || entry.isFile(),
      'Unexpected runtime directory - ' + file
    )

    return '--allow-fs-read=' + file
  })
}
