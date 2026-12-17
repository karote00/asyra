import { EventEmitter } from 'node:events'
import { PassThrough, Writable } from 'node:stream'
import child from 'node:child_process'
import path from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import { fileURLToPath, URL } from 'node:url'
import workers from 'node:worker_threads'
import assert from 'node:assert/strict'

export function connect(exchange, emit, deny) {
  child.spawn = (file, args, options = {}) => {
    const { event } = exchange({ method: 'spawn', file, args, options })

    if (!event) {
      return deny()
    }

    emit('probe', event)
    const { pid } = event
    const remote = new EventEmitter()

    const send = (action, data) => process.send({ pid, action, data })

    Object.assign(remote, {
      pid,
      exitCode: null,
      signalCode: null,
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      stdin: new Writable({
        write(chunk, _, done) {
          send('input', chunk.toString('base64'))
          done()
        },

        final(done) {
          send('end')
          done()
        }
      }),

      kill(signal = 'SIGTERM') {
        return (
          remote.exitCode === null &&
          !remote.signalCode &&
          send('signal', signal)
        )
      },

      send: (data) => send('message', data)
    })

    function receive(message) {
      if (message.pid !== pid) {
        return
      }

      const { stream, data, code, signal } = message

      if (stream === 'ipc') {
        remote.emit('message', data)
      } else if (stream) {
        remote[stream].write(Buffer.from(data, 'base64'))
      } else {
        process.off('message', receive)
        remote.exitCode = code
        remote.signalCode = signal
        remote.stdout.end()
        remote.stderr.end()
        remote.emit('exit', code, signal)
        remote.emit('close', code, signal)
      }
    }

    process.on('message', receive)
    process.nextTick(() => remote.emit('spawn'))

    return remote
  }
}

export function deadlineGuard(exchange, emit, deny) {
  const query = (request) => {
    const result = exchange(request)

    if (result.error) {
      return deny()
    }

    if (result.missing) {
      throw Object.assign(Error('No such process'), { code: 'ESRCH' })
    }

    return result
  }

  child.execFileSync = (file, args, options) =>
    query({ method: 'inspect', file, args, options }).stdout
  process.kill = (pid, signal) => query({ method: 'kill', pid, signal }).ok
  if (workers.isMainThread) {
    let count = 0

    workers.Worker = new Proxy(workers.Worker, {
      construct(target, args) {
        const [program, options] = args
        const source =
          'apps/asyra-design/test-data/ai-drawing/live-test-deadline.mjs'

        if (
          ++count > 6 ||
          !(program instanceof URL) ||
          fileURLToPath(program) !== path.resolve(source) ||
          Object.keys(options).join() !== 'workerData' ||
          options.workerData?.owner !== 'local-live-deadline'
        ) {
          return deny()
        }

        const worker = Reflect.construct(target, [
          program,
          {
            ...options,
            execArgv: [
              '--permission',
              ...process.execArgv.filter((arg) =>
                /^--allow-fs-(read|write)=/.test(arg)
              ),
              '--import',
              new URL('deadline-preload.mjs', import.meta.url).href
            ]
          }
        ])

        emit('deadline-worker', { threadId: worker.threadId, program: source })

        return worker
      }
    })
  }
}

export function preload(guard, exchange) {
  assert.ok(
    process.permission &&
      ['child', 'worker', 'fs.read', 'fs.write'].every(
        (key) => !process.permission.has(key)
      )
  )

  const deny = () => {
    exchange({ method: 'unauthorized' })
    throw Error('Unplanned process')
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
    child[method] = deny
  }

  child.ChildProcess.prototype.spawn = deny
  guard(exchange, () => undefined, deny)
  syncBuiltinESMExports()
}
