import child from 'node:child_process'
import { readSync, writeSync } from 'node:fs'

const pages = ['current', 'npm-prefix', 'obsolete']
const allowed = new Map([
  [
    'apps/asyra-design/__tests__/app-environment.test.mjs',
    ['backend-environment']
  ],
  [
    'apps/asyra-design/scripts/__tests__/native-client-admission.test.mjs',
    ['node-version']
  ],
  ['scripts/__tests__/node-runtime-contract.test.mjs', ['yarn-version']],
  ['.github/__tests__/app-cloudflare.test.mjs', pages],
  ['.github/__tests__/site-cloudflare.test.mjs', pages]
])

export const probesFor = (entry) => allowed.get(entry)

// The restricted test process cannot launch anything. File descriptor 4
// carries synchronous requests to the separate command owner.
function exchange(request) {
  const pause = new Int32Array(new SharedArrayBuffer(4))

  function transfer(fn) {
    for (;;) {
      try {
        return fn()
      } catch (error) {
        if (error.code !== 'EAGAIN' && error.code !== 'EINTR') {
          throw error
        }

        Atomics.wait(pause, 0, 0, 2)
      }
    }
  }

  const line = Buffer.from(JSON.stringify(request) + '\n')
  let sent = 0

  while (sent < line.length) {
    const n = transfer(() => writeSync(4, line, sent, line.length - sent))

    if (!n) {
      throw new Error('Closed process channel')
    }

    sent += n
  }

  const buffer = Buffer.alloc(16384)
  const chunks = []

  for (;;) {
    const size = transfer(() => readSync(4, buffer, 0, buffer.length, null))

    if (!size) {
      throw new Error('Missing process verdict')
    }

    chunks.push(Buffer.from(buffer.subarray(0, size)))
    if (buffer[size - 1] === 10) {
      return JSON.parse(Buffer.concat(chunks).toString())
    }
  }
}

export function guardProbe(emit) {
  function deny() {
    emit('launch', { method: 'unplanned probe' })
    throw new Error('Unplanned process')
  }

  for (const method of [
    'exec',
    'execFile',
    'spawn',
    'fork',
    'spawnSync',
    'execSync'
  ]) {
    child[method] = deny
  }

  child.ChildProcess.prototype.spawn = deny
  child.execFileSync = (file, args, options = {}) => {
    if (options.shell || options.input !== undefined) {
      return deny()
    }

    const { error, event, stdout } = exchange({
      method: 'execFileSync',
      file,
      args,
      cwd: options.cwd ?? process.cwd(),
      source: options.env?.SOURCE_SHA
    })

    if (error || !event) {
      return deny()
    }

    emit('probe', event)

    return options.encoding ? stdout : Buffer.from(stdout)
  }
}
