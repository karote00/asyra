import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { performance } from 'node:perf_hooks'
import { restrictBundler } from './tool-process.mjs'

const { op, flags, mounted } = JSON.parse(
  fs.readFileSync(process.env.TEST_REQUEST ?? 0, 'utf8')
)
const observe = restrictBundler({ flags })

process.env.VITEST = 'true'
process.env.TEST = 'true'
const phases = {}
const { createVitest, experimental_getRunnerTask } = await import(
  pathToFileURL(path.join(process.env.TOOL_ROOT, 'vitest/dist/node.js'))
)
const [file, config] = op.roots
const root = process.env.SOURCE_ROOT
const entry = path.resolve(root, file)
const files = []
const collected = []
const started = []
const finished = []
const errors = []
const outcomes = []

const descriptor = (t) => ({ name: t.name, id: t.id, line: t.location?.line })

const reporter = {
  onTestModuleCollected(module) {
    files.push(path.relative(root, module.moduleId))
    for (const t of module.children.allTests()) {
      collected.push(descriptor(t))
    }
  },

  onTestCaseReady(t) {
    started.push(t.id)
  },

  onTestCaseResult(t) {
    finished.push({ ...descriptor(t), status: t.result().state })
  },

  onTestRunEnd(modules, issues, reason) {
    outcomes.push(reason)
    errors.push(...issues, ...modules.flatMap((m) => m.errors()))
    for (const m of modules) {
      const diagnostics = m.diagnostic()
      const task = experimental_getRunnerTask(m)

      // The fetch waits overlap setup and collection. Do not add them to elapsed time.
      Object.assign(phases, {
        environmentMs: diagnostics.environmentSetupDuration,
        prepareMs: diagnostics.prepareDuration,
        setupMs: diagnostics.setupDuration,
        collectMs: diagnostics.collectDuration,
        transformWaitMs:
          (task.setupFetchDuration ?? 0) + (task.collectFetchDuration ?? 0),
        testsMs: diagnostics.duration
      })
      for (const t of m.children.allTests()) {
        errors.push(...(t.result().errors ?? []))
      }
    }
  }
}

function unmounted(id) {
  return (
    id.startsWith('@asyra/') &&
    !mounted.includes(id.split('/').slice(0, 2).join('/'))
  )
}

const monitor = {
  name: 'inspect-membership',
  enforce: 'pre',

  // Vitest resolves mocks before running the module. Keep unmounted names
  // local so Vite cannot resolve a parent checkout's build. Only a registered
  // mock can satisfy the import.
  resolveId(id) {
    if (unmounted(id)) {
      return id
    }
  },

  load(id) {
    if (unmounted(id)) {
      throw new Error('Unmounted workspace - ' + id)
    }
  },

  transform(source, id) {
    if (id !== entry) {
      return
    }

    const points = new Map()

    for (const site of op.cases) {
      for (const domain of site.domains) {
        if (domain.size === null) {
          points.set(domain.key, domain)
        }
      }
    }

    let code = source

    for (const { key, end } of [...points.values()].sort(
      (a, b) => b.key - a.key
    )) {
      code =
        code.slice(0, key) +
        "((rows)=>{process.emit('validation:domain'," +
        key +
        ',rows);return rows})(' +
        code.slice(key, end) +
        ')' +
        code.slice(end)
    }

    return (
      code +
      "\nprocess.emit('validation:environment',globalThis.__vitest_worker__.environment.name)\n"
    )
  }
}

let runner

try {
  runner = await createVitest(
    'test',
    {
      config: path.resolve(root, config),
      watch: false,
      run: true,
      cache: false,
      fsModuleCache: false,
      pool: 'forks',
      maxWorkers: 1,
      // Start lazily. The checkout contains exactly one test. A prewarmed
      // process would be discarded when Vitest isolates a new environment.
      fileParallelism: true,
      allowOnly: false,
      retry: 0,
      testTimeout: 0,
      hookTimeout: 0,
      includeTaskLocation: true,
      passWithNoTests: false,
      environment: op.environment,
      reporters: [reporter],
      coverage: { enabled: false },
      update: false
    },
    {
      envDir: false,
      publicDir: path.join(process.env.TOOL_CACHE, 'empty-public'),
      cacheDir: process.env.TOOL_CACHE,
      plugins: [monitor]
    }
  )
  phases.harnessMs = performance.now()
  await runner.start([entry])
} catch (error) {
  fs.writeSync(2, error.stack + ' - ' + error.resource + '\n')
  throw error
} finally {
  const closing = performance.now()

  await runner?.close()
  phases.closeMs = performance.now() - closing
  observe()
}

if (errors.length || process.exitCode) {
  throw new Error(
    'Vitest failure - ' +
      errors
        .slice(0, 3)
        .map((e) => e.stack ?? e.message)
        .join(' - ')
        .slice(0, 1800)
  )
}

assert.deepEqual(outcomes, ['passed'])
const usage = process.cpuUsage()

phases.harnessCpuUs = usage.user + usage.system
phases.harnessPeakKiB = process.resourceUsage().maxRSS
fs.writeFileSync(
  process.env.TEST_REPORT ?? 3,
  JSON.stringify({
    phases,
    pid: process.pid,
    fsModuleCache: runner.config.fsModuleCache,
    tools: [process.env.TOOL_KEY],
    ...observe(),
    files,
    collected,
    started,
    finished,
    errors: errors.length
  })
)
