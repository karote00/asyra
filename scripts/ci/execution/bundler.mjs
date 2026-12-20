import { verifyBindings } from './tool-process.mjs'
import { verifySite, buildSite } from './site.mjs'
import { verifyEditor } from './editor-proof.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { isolatedTree } from './materialize.mjs'
import { runtimeReadFlags, toolGrants } from './grants.mjs'
import { safePath } from '../planning/paths.mjs'
import { isDigest } from '../planning/identity.mjs'

const harness = fileURLToPath(new URL('./vite-child.mjs', import.meta.url))
const editorHarness = fileURLToPath(
  new URL('./editor-child.mjs', import.meta.url)
)
const observer = fileURLToPath(new URL('./tool-process.mjs', import.meta.url))

export function verifyBundle({ operation: op, tools }, { pid, observed }) {
  if (op.tool === 'next') {
    return verifySite({ operation: op, tools }, { pid, observed })
  }

  const { addons, configured, outputs, target, writes, modules, output } =
    observed

  assert.ok(['node', 'vite'].includes(op.tool))
  assert.equal(op.runner, 'build')
  assert.equal(observed.pid, pid)
  assert.deepEqual(observed.tools, tools)
  assert.equal(tools.length, 1)
  verifyBindings(addons)

  if (op.tool === 'node') {
    return verifyEditor(op, observed)
  }

  assert.equal(configured, 1)
  assert.equal(observed.configName, op.args[2] ?? 'vite.config.ts')
  assert.ok(op.inputs.includes(op.owner + '/' + observed.configName))
  if (op.server) {
    assert.equal(target, op.server)
    assert.equal(observed.configName, 'vite.' + op.server + '.config.ts')
    assert.deepEqual(outputs, [[op.server + '.js']])
    assert.ok(modules.includes(op.owner + '/' + op.server + '.ts'))
  } else {
    assert.ok(['', 'frontend'].includes(target))
  }

  const inputs = new Set(op.inputs)

  assert.ok(modules.length > 0 && new Set(modules).size === modules.length)
  for (const file of modules) {
    assert.ok(
      safePath(file) &&
        (inputs.has(file) ||
          (op.mounts ?? op.needs).some((id) =>
            file.startsWith(id.slice(6) + '/dist/')
          )),
      'Unexpected bundled module - ' + file
    )
  }

  assert.equal(outputs.length, op.declarations ? 2 : 1)
  const expected = new Set(op.declarations)

  for (const group of outputs) {
    assert.ok(group.length && group.length === new Set(group).size)
    for (const name of group) {
      assert.ok(safePath(name))
      expected.add(path.join(target, name))
    }
  }

  const prefix = op.owner + '/public/'

  for (const file of op.inputs) {
    if (file.startsWith(prefix)) {
      expected.add(path.join(target, file.slice(prefix.length)))
    }
  }

  assert.deepEqual(writes, [...expected].sort())
  const required = op.declarations
    ? ['index.es.js', 'index.umd.js', 'design-system.css', 'index.d.ts']
    : op.inputs
        .filter(
          (file) => path.dirname(file) === op.owner && file.endsWith('.html')
        )
        .map((f) => path.basename(f))

  if (op.server) {
    required.push(op.server + '.js')
  }

  assert.ok(required.length)
  for (const name of required) {
    assert.ok(expected.has(path.join(target, name)), 'Missing entry - ' + name)
  }

  assert.ok(
    isDigest(output.digest) &&
      output.bytes > 0 &&
      output.members >= writes.length
  )
}

export function bundle({
  item,
  source,
  parent,
  tool,
  archive,
  launch = spawnSync
}) {
  const { operation: op, key } = item

  if (op.tool === 'next') {
    return buildSite({ item, source, parent, tool, archive })
  }

  assert.ok(
    ['node', 'vite'].includes(op.tool) &&
      op.runner === 'build' &&
      op.cwd === op.owner &&
      safePath(op.cwd)
  )
  archive.check(op.id)

  return isolatedTree({ op, source, parent }, (area) => {
    const { cwd, env } = area
    const worker = op.tool === 'node' ? editorHarness : harness
    const root = path.join(cwd, op.cwd)
    const flags = [
      '--permission',
      ...(op.tool === 'node' ? ['--allow-child-process'] : []),
      '--allow-addons',
      ...[cwd, worker, observer].map((file) => '--allow-fs-read=' + file)
    ]

    // Bound upward workspace detection to this isolated checkout.
    fs.writeFileSync(
      path.join(cwd, 'package.json'),
      JSON.stringify({ private: true, workspaces: [op.cwd] }),
      { mode: 0o444, flag: 'wx' }
    )
    archive.mount(op, area)
    if (op.tool === 'node') {
      const { name, dir } = op.editor

      assert.ok(op.inputs.includes(dir + '/package.json'))
      const manifest = JSON.parse(
        fs.readFileSync(path.join(cwd, dir, 'package.json'), 'utf8')
      )

      assert.equal(manifest.name, name)
      const workspace = manifest.exports?.['./workspace']

      assert.ok(typeof workspace === 'string' && workspace.startsWith('./src/'))
      assert.ok(safePath(workspace.slice(2)))
      assert.ok(op.inputs.includes(dir + workspace.slice(1)))
      assert.ok(!area.packages.has(name))
      area.packages.set(name, dir)
      const scratch = path.join(cwd, 'tmp')

      fs.mkdirSync(scratch)
      flags.push('--allow-fs-write=' + scratch)
    }

    toolGrants(op, tool, area, flags)
    flags.push(...runtimeReadFlags(op.tools))
    const dist = path.join(root, 'dist')

    for (const dir of [dist, path.join(cwd, 'node_modules/.vite-temp')]) {
      fs.mkdirSync(dir)
      flags.push('--allow-fs-write=' + dir)
    }

    const pending = launch(process.execPath, [...flags, worker], {
      cwd: root,
      env: {
        ...env,
        SOURCE_ROOT: cwd,
        LANG: 'C',
        TZ: 'UTC',
        CI: 'true',
        NODE_ENV: 'production'
      },
      input: JSON.stringify(op),
      stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024
    })

    function complete(proc) {
      if (proc.error) {
        throw proc.error
      }

      assert.equal(proc.status, 0, op.id + ' - ' + proc.stderr.slice(0, 3900))
      assert.equal(proc.signal, null)
      const observed = JSON.parse(proc.output[3])
      const report = {
        id: op.id,
        key,
        pid: proc.pid,
        status: 'passed',
        observed
      }

      observed.writes = fs
        .readdirSync(dist, { withFileTypes: true, recursive: true })
        .filter((entry) => {
          assert.ok(entry.isFile() || entry.isDirectory())

          return entry.isFile()
        })
        .map((entry) =>
          path.relative(dist, path.join(entry.parentPath, entry.name))
        )
        .sort()

      const folder = fs.mkdtempSync(path.join(parent, 'bundle-'))

      fs.renameSync(op.server ? path.join(dist, op.server) : dist, folder)
      archive.finish(item, folder, (summary) => {
        observed.output = summary
        verifyBundle(item, report)
      })

      return report
    }

    return pending instanceof Promise
      ? pending.then(complete)
      : complete(pending)
  })
}
