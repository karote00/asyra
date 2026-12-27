import workers from 'node:worker_threads'
import { vectorWorker } from './vtracer-worker.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import child from 'node:child_process'
import path from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import { types } from 'node:util'

const thread = JSON.parse(process.env.TEST_THREAD)
const modules = JSON.parse(process.env.TEST_MODULES)

assert.ok(
  process.permission &&
    process.permission.has('addon') === Boolean(modules.length) &&
    process.permission.has('worker') === Boolean(thread) &&
    !['fs.read', 'fs.write', 'child'].some((name) =>
      process.permission.has(name)
    )
)
const journal = process.env.TEST_JOURNAL
const write = fs.appendFileSync.bind(fs)

function record(row) {
  write(journal, JSON.stringify(row) + '\n')
}

record({ type: 'worker', pid: process.pid })
const cpu = process.cpuUsage.bind(process)
const resources = process.resourceUsage.bind(process)

function recordUsage() {
  const usage = cpu()

  record({
    type: 'usage',
    workerCpuUs: usage.user + usage.system,
    workerPeakKiB: resources().maxRSS
  })
}

if (modules.length) {
  const root = fs.realpathSync(process.env.TOOL_ROOT)
  const resolve = fs.realpathSync
  const dlopen = process.dlopen
  const permitted = new Set(modules)

  process.dlopen = function (module, filename, ...args) {
    const absolute = resolve(filename)
    const file = path.relative(root, absolute)

    if (!permitted.has(file)) {
      record({ type: 'denied', method: 'dlopen' })
      throw new Error('Unregistered test module - ' + file)
    }

    const result = dlopen.call(this, module, absolute, ...args)

    record({ type: 'native', file })

    return result
  }
}

for (const method of [
  'exec',
  'execSync',
  'execFile',
  'execFileSync',
  'spawn',
  'spawnSync',
  'fork'
]) {
  child[method] = () => {
    record({ type: 'denied', method })
    throw new Error('Denied test effect - ' + method)
  }
}

for (const method of [
  'readFileSync',
  'readFile',
  'openSync',
  'open',
  'createReadStream',
  'writeFileSync',
  'writeFile'
]) {
  const fn = fs[method]

  fs[method] = function (...args) {
    try {
      return fn.apply(this, args)
    } catch (error) {
      if (error.code === 'ERR_ACCESS_DENIED') {
        record({ type: 'denied', method })
      }

      throw error
    }
  }
}

if (thread) {
  let started = 0

  workers.Worker = new Proxy(workers.Worker, {
    construct(target, args) {
      try {
        assert.ok(started < thread.count)
        const worker = Reflect.construct(
          target,
          vectorWorker(args, thread, process.env.TOOL_ROOT)
        )

        started++
        record({
          type: 'thread',
          threadId: worker.threadId,
          tool: thread.tool,
          program: thread.program
        })

        return worker
      } catch (error) {
        record({
          type: 'denied',
          method: 'Worker - ' + error.message.slice(0, 300)
        })
        throw error
      }
    }
  })
}

syncBuiltinESMExports()
const setSize = Object.getOwnPropertyDescriptor(Set.prototype, 'size').get

process.on('validation:domain', (key, rows) => {
  let size

  if (Array.isArray(rows)) {
    size = rows.length
  } else if (types.isSet(rows)) {
    size = setSize.call(rows)
  }

  if (!size) {
    throw new Error('Invalid case parameters')
  }

  record({ type: 'domain', key, size })
})
process.on('validation:environment', (environment) => {
  record({ type: 'environment', environment })
  globalThis.__vitest_worker__.onCleanup(recordUsage)
})
