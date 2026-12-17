import { readSync, writeSync } from 'node:fs'

// The restricted test process cannot launch anything. File descriptor 4
// carries synchronous requests to the separate command owner.
export function exchange(request) {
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
