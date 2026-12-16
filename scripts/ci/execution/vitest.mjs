import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { isolatedTree } from './materialize.mjs'
import { toolGrants } from './grants.mjs'
import { verifyRegistration } from './vitest-membership.mjs'
import { safePath } from '../planning/paths.mjs'

const script = (name) =>
  fileURLToPath(new URL('./' + name + '.mjs', import.meta.url))

const harness = script('vitest-child')
const guard = script('vitest-observer')
const observer = script('tool-process')

function configModules(op) {
  if (
    !op.tools.includes('vite') ||
    !op.inputs.some((file) =>
      /^vite\.config\.[cm]?[jt]s$/.test(path.posix.relative(op.owner, file))
    )
  ) {
    return []
  }

  const platform =
    process.platform +
    '-' +
    process.arch +
    (process.platform === 'linux' ? '-gnu' : '')
  const names = ['@rollup/rollup-' + platform + '/rollup.' + platform + '.node']

  if (process.platform === 'darwin') {
    names.push('fsevents/fsevents.node')
  }

  if (op.tools.includes('@tailwindcss/vite')) {
    names.push(
      'lightningcss-' + platform + '/lightningcss.' + platform + '.node',
      '@tailwindcss/oxide-' +
        platform +
        '/tailwindcss-oxide.' +
        platform +
        '.node'
    )
  }

  return names
}

export function verifyVitest(
  { operation: op, tools, services },
  { pid, observed }
) {
  assert.ok(['vitest', 'supervised'].includes(op.runner))
  if (op.runner === 'supervised') {
    const supervisor = observed.supervisor

    assert.equal(supervisor.pid, pid)
    assert.equal(supervisor.child, observed.pid)
    assert.ok(
      pid !== observed.pid &&
        Number.isFinite(supervisor.wallMs) &&
        supervisor.wallMs >= 0
    )
    assert.deepEqual(supervisor.files, [op.args.at(-1)])
    assert.equal(supervisor.reaped, true)
    assert.equal(supervisor.exitCode, 0)
    assert.equal(supervisor.outcome, 'passed')
    if (op.change === 'edited') {
      assert.equal(supervisor.cases, observed.finished.length)
      assert.equal(supervisor.progress.completed, supervisor.cases)
      assert.equal(supervisor.progress.kind, 'final')
      assert.equal(supervisor.progress.outcome, 'complete')
    } else {
      assert.equal(supervisor.cases, 0)
      assert.equal(supervisor.progress, null)
    }
  } else {
    assert.equal(pid, observed.pid)
    assert.equal(observed.supervisor, undefined)
  }

  const allowed = configModules(op)

  assert.ok(Array.isArray(observed.nativeModules))
  if (allowed.length) {
    assert.ok(
      observed.nativeModules.includes(allowed[0]),
      'Missing Rollup observation'
    )
  }

  for (const file of observed.nativeModules) {
    assert.ok(allowed.includes(file), 'Unexpected test module - ' + file)
  }

  assert.equal(observed.errors, 0)
  assert.equal(observed.workers.length, 1)
  assert.ok(services?.length > 0)
  assert.deepEqual(
    observed.services.map(({ owner, tool, version }) => ({
      owner,
      tool,
      version
    })),
    services
  )
  assert.deepEqual(observed.workers, [observed.worker])
  const pids = [
    observed.pid,
    observed.worker,
    ...observed.services.map((r) => r.pid)
  ]

  assert.ok(
    pids.every((n) => Number.isSafeInteger(n) && n > 0) &&
      new Set(pids).size === pids.length
  )
  assert.deepEqual(observed.tools, tools)
  assert.equal(tools.length, 1)
  assert.deepEqual(observed.files, [op.roots[0]])
  assert.equal(observed.environment, op.environment)
  verifyRegistration(op.cases, observed)
}

export function runVitest({ item, source, parent, tool, archive }) {
  const { operation: op, key } = item
  const [file, config] = op.roots

  assert.ok(
    item.services?.length &&
      item.services[0].owner === 'vitest' &&
      item.services.length <= 2
  )
  if (item.services.length === 2) {
    assert.ok(op.svg && item.services[1].owner === 'vite-plugin-svgr')
  }

  assert.ok(
    ['vitest', 'supervised'].includes(op.runner) &&
      safePath(file) &&
      safePath(op.owner) &&
      op.owner === op.cwd
  )
  assert.ok(
    file.startsWith(op.owner + '/') &&
      op.args.at(-1) === path.relative(op.owner, file)
  )
  assert.equal(config, op.owner + '/vitest.config.ts')

  return isolatedTree({ op, source, parent }, (area) => {
    const { cwd, env } = area
    const root = path.join(cwd, op.owner)

    assert.equal(op.moduleType, 'module')
    const manifest = path.join(root, 'package.json')

    if (fs.existsSync(manifest)) {
      assert.equal(JSON.parse(fs.readFileSync(manifest)).type, op.moduleType)
    }

    fs.writeFileSync(
      path.join(cwd, 'package.json'),
      JSON.stringify({
        private: true,
        type: op.moduleType,
        workspaces: [op.owner]
      }),
      { flag: 'wx', mode: 0o444 }
    )
    const common = ['--permission', '--allow-fs-read=' + cwd]

    archive.mount(op, area)
    toolGrants(op, tool, area, common)
    const journal = path.join(cwd, '.observations')

    fs.writeFileSync(journal, '', { flag: 'wx' })
    const cache = path.join(cwd, '.cache')
    const temp = path.join(cwd, 'node_modules/.vite-temp')

    for (const dir of [cache, temp]) {
      fs.mkdirSync(dir)
    }

    const flags = [
      ...common,
      '--allow-fs-write=' + journal,
      '--allow-fs-read=' + guard,
      '--import=' + guard
    ]
    const nativeModules = configModules(op)

    if (nativeModules.length) {
      flags.push('--allow-addons')
    }

    const supervised = op.runner === 'supervised'
    const wrapper = fileURLToPath(new URL('./supervise.py', import.meta.url))
    const proc = spawnSync(
      supervised ? 'python3' : process.execPath,
      [
        ...(supervised ? ['-I', '-B', '-S', wrapper, process.execPath] : []),
        ...common,
        '--allow-child-process',
        '--allow-addons',
        '--allow-fs-read=' + harness,
        '--allow-fs-read=' + observer,
        '--allow-fs-write=' + temp,
        '--allow-fs-write=' + cache,
        harness
      ],
      {
        cwd: root,
        env: {
          ...env,
          SOURCE_ROOT: cwd,
          TOOL_CACHE: cache,
          TMPDIR: cache,
          TEST_JOURNAL: journal,
          TEST_MODULES: JSON.stringify(nativeModules),
          LANG: 'C',
          TZ: 'UTC',
          CI: 'true',
          NODE_ENV: 'test'
        },
        input: JSON.stringify({ op, flags, services: item.services }),
        stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
        encoding: 'utf8',
        maxBuffer: 8 * 1024 * 1024
      }
    )

    if (proc.error) {
      throw proc.error
    }

    const events = fs
      .readFileSync(journal, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
    const blocked = events.find((r) => r.type === 'denied')

    assert.ok(!blocked, 'Denied test effect - ' + blocked?.method)
    assert.equal(
      proc.status,
      0,
      op.id + ' - ' + proc.stderr.slice(-3200) + ' - ' + proc.stdout.slice(-500)
    )
    assert.equal(proc.signal, null)
    const observed = JSON.parse(proc.output[3])

    assert.deepEqual(
      events
        .filter((r) => !['domain', 'native'].includes(r.type))
        .map((r) => r.type),
      ['worker', 'environment']
    )
    observed.nativeModules = events
      .filter((e) => e.type === 'native')
      .map((e) => e.file)
    observed.worker = events[0].pid
    observed.environment = events.find(
      (e) => e.type === 'environment'
    ).environment
    observed.domains = events
      .filter((e) => e.type === 'domain')
      .map(({ key, size }) => ({ key, size }))
    const report = { id: op.id, key, pid: proc.pid, status: 'passed', observed }

    verifyVitest(item, report)

    return report
  })
}
