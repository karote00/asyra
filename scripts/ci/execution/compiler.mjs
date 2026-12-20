import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { isolatedTree } from './materialize.mjs'
import { toolGrants } from './grants.mjs'
import { safePath } from '../planning/paths.mjs'
import { isDigest } from '../planning/identity.mjs'

const harness = fileURLToPath(
  new URL('./typescript-child.mjs', import.meta.url)
)

export function verifyCompiler({ operation: op, tools }, { pid, observed }) {
  const { roots, files, writes, output } = observed

  assert.equal(pid, observed.pid)
  assert.equal(observed.errors, 0)
  assert.equal(observed.programs, 1)
  assert.deepEqual(observed.tools, tools)
  assert.equal(tools.length, 1)
  const members = op.members ?? op.roots

  assert.deepEqual(roots, [...members].sort())
  assert.ok(roots.length && new Set(roots).size === roots.length)
  const inputs = new Set(op.inputs)
  const opened = new Set(files)

  assert.equal(opened.size, files.length)
  for (const file of roots) {
    assert.ok(
      inputs.has(file) && opened.has(file),
      'Unchecked compiler root - ' + file
    )
  }

  for (const file of files) {
    assert.ok(
      safePath(file) &&
        (inputs.has(file) ||
          (op.mounts ?? op.needs).some((id) =>
            file.startsWith(id.slice(6) + '/dist/')
          )),
      'Undeclared compiler file - ' + file
    )
  }

  if (op.runner === 'build') {
    assert.deepEqual(writes, op.writes)
    const dirs = new Set()

    for (const file of writes) {
      let dir = path.dirname(file)

      while (dir !== '.') {
        dirs.add(dir)
        dir = path.dirname(dir)
      }
    }

    assert.ok(
      isDigest(output.digest) &&
        output.bytes > 0 &&
        output.members === writes.length + dirs.size &&
        writes.length > 0
    )
    assert.equal(new Set(writes).size, writes.length)
    for (const file of writes) {
      assert.ok(
        safePath(file) &&
          !file.includes('__tests__/') &&
          !/\.(?:spec|test)\./.test(file)
      )
    }
  } else {
    assert.equal(output, null)
    assert.deepEqual(writes, [])
  }
}

export function compileTypes({
  item,
  source,
  parent,
  tool,
  archive,
  launch = spawnSync
}) {
  const { operation: op, key } = item

  assert.ok(op.runner === 'tsc' || (op.runner === 'build' && op.tool === 'tsc'))
  const emit = op.runner === 'build'

  if (emit) {
    archive.check(op.id)
  }

  return isolatedTree({ op, source, parent }, (area) => {
    const { cwd, env } = area
    const flags = [
      '--permission',
      '--allow-fs-read=' + harness,
      '--allow-fs-read=' + cwd
    ]

    archive.mount(op, area)
    toolGrants(op, tool, area, flags)
    if (emit) {
      env.OUTPUT = fs.mkdtempSync(path.join(parent, 'output-'))
      flags.push(
        '--allow-fs-write=' + env.OUTPUT,
        '--allow-fs-read=' + env.OUTPUT
      )
    }

    const pending = launch(process.execPath, [...flags, harness], {
      cwd,
      env: { ...env, TZ: 'UTC', LANG: 'C', CI: 'true' },
      input: JSON.stringify(op),
      stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024
    })

    function complete(proc) {
      if (proc.error) {
        throw proc.error
      }

      assert.equal(proc.status, 0, op.id + ' - ' + proc.stderr.slice(0, 1600))
      assert.equal(proc.signal, null)
      const observed = JSON.parse(proc.output[3])

      observed.output = null
      const report = {
        id: op.id,
        key,
        pid: proc.pid,
        status: 'passed',
        observed
      }

      if (emit) {
        archive.finish(item, env.OUTPUT, (summary) => {
          observed.output = summary
          verifyCompiler(item, report)
        })
      } else {
        verifyCompiler(item, report)
      }

      return report
    }

    return pending instanceof Promise
      ? pending.then(complete)
      : complete(pending)
  })
}
