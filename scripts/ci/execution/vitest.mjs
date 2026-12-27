import { verifyBindings } from './tool-process.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { launchChild } from './vitest-process.mjs'
import { isolatedTree } from './materialize.mjs'
import { runtimeReadFlags, toolGrants } from './grants.mjs'
import { moduleGrants, verifyEffects } from './vitest-effects.mjs'
import { verifyRegistration } from './vitest-membership.mjs'
import { safePath } from '../planning/paths.mjs'
import { clock } from './timings.mjs'

const script = (name) =>
  fileURLToPath(new URL('./' + name + '.mjs', import.meta.url))

const harness = script('vitest-child')
const guard = script('vitest-observer')
const observer = script('tool-process')

export function verifyVitest({ operation: op, tools }, { pid, observed }) {
  assert.ok(['vitest', 'supervised'].includes(op.runner))
  verifyEffects(op, observed, pid)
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
    if (!op.fixture) {
      assert.equal(pid, observed.pid)
    }

    assert.equal(observed.supervisor, undefined)
  }

  assert.equal(observed.errors, 0)
  assert.equal(observed.fsModuleCache, false)
  assert.equal(observed.workers.length, 1)
  verifyBindings(observed.addons)
  assert.deepEqual(observed.workers, [observed.worker])
  const pids = [observed.pid, observed.worker, observed.watchdog]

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

export async function runVitest({
  item,
  source,
  parent,
  tool,
  archive,
  phases = {}
}) {
  const { operation: op, key } = item
  const [file, config] = op.roots

  assert.ok(op.tools.includes('vite') && op.tools.includes('vitest'))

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

  const start = clock()

  return isolatedTree({ op, source, parent, phases }, async (area) => {
    phases.treeMs = clock() - start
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

    const mounting = clock()

    archive.mount(op, area)
    toolGrants(op, tool, area, common)
    phases.mountMs = clock() - mounting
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
      ...area.writable.map((dir) => '--allow-fs-write=' + dir),
      '--allow-fs-read=' + guard,
      '--allow-fs-read=' + script('vtracer-worker'),
      '--import=' + guard
    ]

    const nativeModules = moduleGrants(op, tool, flags)
    const supervised = op.runner === 'supervised'

    if (op.fixture) {
      assert.ok(!supervised && area.writable.length === 1)
      env.TEST_FIXTURE = op.fixture
      const client = script('vitest-client')

      flags.push(
        '--allow-fs-read=' + client,
        '--allow-fs-read=' + script('exchange'),
        '--import=' + client
      )
    }

    const wrapper = fileURLToPath(new URL('./supervise.py', import.meta.url))
    const launching = clock()
    const proc = await launchChild(
      supervised ? 'python3' : process.execPath,
      [
        ...(supervised ? ['-I', '-B', '-S', wrapper, process.execPath] : []),
        ...(op.fixture ? [script('vitest-broker')] : []),
        ...common,
        ...runtimeReadFlags(['vitest']),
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
          HOME: cache,
          XDG_DATA_HOME: cache,
          TMPDIR: cache,
          TEST_JOURNAL: journal,
          TEST_THREAD: JSON.stringify(op.thread ?? null),
          TEST_MODULES: JSON.stringify(nativeModules),
          LANG: 'C',
          TZ: 'UTC',
          CI: 'true',
          NODE_ENV: 'test'
        },
        input: JSON.stringify({
          op,
          flags,
          mounted: [...area.packages.keys()]
        }),
        stdio: Array(op.fixture ? 5 : 4).fill('pipe'),
        maxBuffer: 8 * 1024 * 1024
      }
    )

    phases.childMs = clock() - launching
    const verifying = clock()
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
    const { phases: diagnostics, ...observed } = JSON.parse(proc.output[3])
    const usage = events.find((event) => event.type === 'usage')

    Object.assign(phases, diagnostics, {
      workerCpuUs: usage?.workerCpuUs ?? null,
      workerPeakKiB: usage?.workerPeakKiB ?? null
    })

    if (op.fixture) {
      observed.fixture = JSON.parse(proc.output[4])
    }

    assert.deepEqual(
      events
        .filter(
          (r) => !['domain', 'native', 'thread', 'usage'].includes(r.type)
        )
        .map((r) => r.type),
      ['worker', 'environment']
    )
    observed.threads = events
      .filter((e) => e.type === 'thread')
      .map(({ tool, program, threadId }) => ({ tool, program, threadId }))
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
    phases.verifyMs = clock() - verifying

    return report
  })
}
