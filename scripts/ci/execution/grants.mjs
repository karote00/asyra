import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const tools = new WeakMap()

export function admit(resource, dependencies) {
  tools.set(Object.freeze(resource), dependencies)
}

export function nodeGrants(op, resource, area, options) {
  const names = op.tools
  const dependencies = tools.get(resource)

  assert.ok(
    dependencies && names.every((name) => Object.hasOwn(dependencies, name)),
    'Missing verified tools'
  )
  const { env, cwd } = area
  const root = resource.path

  assert.ok(path.isAbsolute(root) && !/[*,]/.test(root))
  fs.symlinkSync(root, path.join(cwd, 'node_modules'), 'dir')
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

  const { addons, worker } = permissions(names)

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

export function permissions(names = []) {
  const addons = []

  if (names.includes('sharp')) {
    addons.push('@img/sharp-')
  }

  if (names.includes('vitest')) {
    addons.push('@rollup/rollup-')
    if (process.platform === 'darwin') {
      addons.push('fsevents/')
    }
  }

  return {
    addons,
    worker: names.includes('@visioncortex/vtracer')
      ? '@visioncortex/vtracer'
      : null
  }
}
