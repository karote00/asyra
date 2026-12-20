import { spawn } from 'node:child_process'

// Collect the same four or five pipes as the synchronous harness. Closing
// all pipes must precede reading the journal and removing the private tree.
export function launchChild(file, args, { input, maxBuffer, ...options }) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, options)
    const buffers = child.stdio.map(() => [])
    let error
    let bytes = 0

    function fail(reason) {
      if (error) {
        return
      }

      error = reason
      child.kill('SIGKILL')
    }

    child.on('error', fail)
    child.stdio.forEach((stream, index) => {
      stream.on('error', fail)
      if (index === 0) {
        return
      }

      stream.on('data', (chunk) => {
        bytes += chunk.length
        if (bytes > maxBuffer) {
          fail(new Error('Isolated child output exceeded its buffer'))
        }

        if (!error) {
          buffers[index].push(chunk)
        }
      })
    })
    child.once('close', (status, signal) => {
      if (error) {
        reject(error)

        return
      }

      const output = buffers.map((parts) =>
        Buffer.concat(parts).toString('utf8')
      )

      resolve({
        pid: child.pid,
        status,
        signal,
        output,
        stdout: output[1],
        stderr: output[2]
      })
    })
    child.stdin.end(input)
  })
}
