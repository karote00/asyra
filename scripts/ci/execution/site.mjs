import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { URL } from 'node:url'
import { isolatedTree } from './materialize.mjs'
import { checkTool, linkPackages } from './grants.mjs'
import { isDigest } from '../planning/identity.mjs'
import { safePath } from '../planning/paths.mjs'

const cli = 'node_modules/next/dist/bin/next'
const compiler = 'node_modules/typescript/bin/tsc'
const fork = 'node_modules/next/dist/compiled/jest-worker/processChild.js'

export function verifySite({ operation: op, tools }, { pid, observed }) {
  const { site } = op

  assert.equal(op.runner, 'build')
  assert.equal(op.tool, 'next')
  assert.deepEqual(op.args, ['build'])
  assert.equal(tools.length, 1)
  assert.equal(observed.pid, pid)
  assert.deepEqual(observed.tools, tools)
  const { processes, launches, roots, routes, writes, output } = observed
  const started = new Set()
  const children = []
  const checks = []
  let styles = 0

  for (const proc of processes) {
    assert.ok(
      Number.isSafeInteger(proc.pid) && proc.pid > 0 && !started.has(proc.pid)
    )
    started.add(proc.pid)
    if (proc.pid === pid) {
      assert.equal(proc.program, cli)
    } else if (proc.program === compiler || proc.program === fork) {
      if (proc.program === compiler) {
        checks.push(proc.task)
      } else {
        assert.equal(proc.task, 'worker')
      }

      children.push({ pid: proc.parent, worker: proc.pid })
    } else {
      styles++
      assert.ok(
        safePath(proc.program) &&
          proc.program.startsWith(op.owner + '/dist/build/chunks/') &&
          /^pool_entry-\[turbopack-node\]_transforms_postcss_ts_[\w.-]+\.js$/.test(
            path.basename(proc.program)
          ) &&
          proc.parent === pid
      )
    }
  }

  assert.deepEqual(checks.sort(), ['check', 'config'])
  assert.ok(processes.some((p) => p.program === fork))
  assert.ok(started.has(pid) && children.length > 0 && styles > 0)
  assert.ok(launches.every((e) => started.has(e.pid)))

  const byWorker = (a, b) => a.worker - b.worker

  assert.deepEqual([...launches].sort(byWorker), children.sort(byWorker))
  assert.deepEqual(roots, site.roots)
  assert.deepEqual(routes, site.routes)
  assert.ok(writes.every(safePath) && writes.length === new Set(writes).size)
  for (const name of [
    'BUILD_ID',
    'prerender-manifest.json',
    'required-server-files.json',
    'app-path-routes-manifest.json',
    'routes-manifest.json'
  ]) {
    assert.ok(writes.includes(name), name)
  }

  assert.ok(
    isDigest(output.digest) &&
      output.members >= writes.length &&
      output.bytes > 0
  )
}

// Turbopack externalizes direct server dependencies with relative links
// back to the installation. Archive their verified bytes, never a link
// that would resolve outside the product after moving it.
export function sealExternals(dist, modules, tools) {
  const folder = path.join(dist, 'node_modules')

  if (!fs.existsSync(folder)) {
    return
  }

  assert.ok(
    fs.lstatSync(dist).isDirectory() && fs.lstatSync(folder).isDirectory()
  )
  for (const name of fs.readdirSync(folder)) {
    const file = path.join(folder, name)

    if (!fs.lstatSync(file).isSymbolicLink()) {
      continue
    }

    const pkg = /^([a-z0-9-]+)-[a-f0-9]{16}$/.exec(name)?.[1]

    assert.ok(pkg && tools.includes(pkg), 'Unknown external - ' + name)
    const expected = path.join(modules, pkg)

    assert.equal(fs.realpathSync(file), expected)
    assert.equal(path.resolve(folder, fs.readlinkSync(file)), expected)
    fs.unlinkSync(file)
    fs.cpSync(expected, file, { recursive: true, verbatimSymlinks: true })
  }
}

export function buildSite({ item, tool, parent, source, archive }) {
  const { operation: op, key } = item

  assert.equal(op.tool, 'next')
  assert.deepEqual(op.args, ['build'])
  assert.ok(safePath(op.owner) && op.cwd === op.owner && op.site)
  checkTool(op, tool)
  archive.check(op.id)

  return isolatedTree({ op, parent, source }, (area) => {
    const { cwd } = area
    const app = path.join(cwd, op.owner)
    const dist = path.join(app, 'dist')
    const log = path.join(cwd, '.execution')
    const observer = path.join(log, 'observe.mjs')
    const modules = path.join(cwd, 'node_modules')

    for (const file of [dist, log]) {
      fs.mkdirSync(file)
    }

    fs.copyFileSync(new URL('./site-observer.mjs', import.meta.url), observer)
    archive.mount(op, area)
    // Turbopack rejects symlinks to modules outside its workspace root.
    fs.cpSync(tool.path, modules, {
      recursive: true,
      verbatimSymlinks: true,
      mode: fs.constants.COPYFILE_FICLONE
    })
    linkPackages(area)
    const env = {
      TZ: 'UTC',
      LANG: 'C',
      CI: 'true',
      NODE_ENV: 'production',
      PATH: path.dirname(process.execPath),
      HOME: log,
      TMPDIR: log,
      NEXT_TELEMETRY_DISABLED: '1',
      NODE_OPTIONS: [
        '--permission',
        '--allow-addons',
        '--allow-child-process',
        '--allow-worker',
        '--allow-fs-read=' + cwd,
        ...[log, dist, path.join(app, 'next-env.d.ts')].map(
          (f) => '--allow-fs-write=' + f
        ),
        '--require=' + observer
      ].join(' ')
    }
    const result = spawnSync(process.execPath, [path.join(cwd, cli), 'build'], {
      cwd: app,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 8 * 1024 * 1024
    })

    if (result.error) {
      throw result.error
    }

    const processes = [],
      launches = [],
      programs = []

    for (const file of fs
      .readdirSync(log)
      .filter((f) => /^\d+\.ndjson$/.test(f))) {
      for (const line of fs
        .readFileSync(path.join(log, file), 'utf8')
        .trim()
        .split('\n')) {
        const { type, ...data } = JSON.parse(line)

        assert.equal(file, data.pid + '.ndjson')
        if (type === 'start') {
          processes.push(data)
        } else if (type === 'launch') {
          launches.push(data)
        } else if (type === 'diagnostics') {
          programs.push(data)
        } else {
          throw new Error('Unexpected site event - ' + JSON.stringify(data))
        }
      }
    }

    const details = result.stderr
      .split('\n')
      .filter(
        (line) =>
          !line.includes('SecurityWarning:') && !line.startsWith('(Use ')
      )
      .join('\n')

    assert.equal(
      result.status,
      0,
      details.slice(0, 2650) + ' ' + result.stdout.slice(-450)
    )
    assert.equal(programs.length, 2, 'Missing or repeated site diagnostics')
    const [check, config] = ['check', 'config'].map((task) => {
      const result = programs.find((e) => e.task === task)

      assert.ok(processes.some((p) => p.pid === result?.pid && p.task === task))

      return result
    })
    const roots = config.files.filter(
      (file) =>
        file !== op.owner + '/next-env.d.ts' &&
        !file.startsWith(op.owner + '/dist/')
    )

    assert.ok(
      roots.every((f) => check.files.includes(f)),
      'Missing typechecked source - ' +
        roots.filter((f) => !check.files.includes(f))
    )
    const pages = JSON.parse(
      fs.readFileSync(path.join(dist, 'prerender-manifest.json'))
    ).routes

    sealExternals(dist, modules, op.tools)
    const writes = fs
      .readdirSync(dist, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => path.relative(dist, path.join(f.parentPath, f.name)))
      .sort()
    const observed = {
      pid: result.pid,
      tools: [tool.key],
      processes,
      launches,
      roots,
      routes: Object.keys(pages).sort(),
      writes
    }
    const report = {
      id: op.id,
      key,
      status: 'passed',
      pid: result.pid,
      observed
    }
    const folder = fs.mkdtempSync(path.join(parent, 'site-'))

    fs.renameSync(dist, folder)
    archive.finish(item, folder, (summary) => {
      observed.output = summary
      verifySite(item, report)
    })

    return report
  })
}
