import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

const entry = 'apps/asyra-sim/scripts/local-server.mjs'

export function serverCommand({ file, args, options }) {
  assert.equal(file, process.execPath)
  const { cwd } = options

  assert.deepEqual(options, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
  assert.equal(path.resolve(cwd), cwd)
  assert.match(
    path.relative(process.cwd(), cwd),
    /^apps\/asyra-sim\/\.artifacts\/server-tests\/case-[a-zA-Z0-9]+\/site$/
  )
  const launcher = path.join(path.dirname(cwd), 'server.mjs')

  assert.deepEqual(args, [launcher, args[1]])
  assert.match(args[1], /^--port=\d{4,5}$/)
  const port = Number(args[1].slice(7))

  assert.ok(port >= 1024 && port <= 65535)
  assert.equal(fs.realpathSync(cwd), cwd)
  assert.equal(fs.realpathSync(launcher), launcher)
  assert.ok(fs.lstatSync(launcher).isFile())
  assert.ok(fs.readFileSync(launcher).equals(fs.readFileSync(entry)))
  // The submitted launcher can read only itself and this fixture's site.
  const index = path.join(cwd, 'index.html')

  assert.equal(fs.realpathSync(index), index)
  assert.equal(fs.readFileSync(index, 'utf8'), '<main>Local candidate</main>')

  return {
    cwd,
    args: [
      '--permission',
      '--allow-fs-read=' + launcher,
      '--allow-fs-read=' + cwd,
      ...args
    ]
  }
}

export function serveFixture(proc, commands, denied) {
  let child
  let interrupted = false
  let closed = false

  function send(message) {
    if (proc.connected) {
      proc.send(message)
    }
  }

  function reject(error) {
    denied.push(error.message.slice(0, 220))
    if (child && !closed) {
      child.kill('SIGKILL')
    }

    send({ failure: 'Rejected server fixture' })
  }

  proc.on('message', (message) => {
    try {
      if (denied.length || closed) {
        throw new Error('Closed server channel')
      }

      if (message.action === 'interrupt') {
        assert.ok(child && !interrupted)
        assert.deepEqual(message, { action: 'interrupt', signal: 'SIGINT' })
        interrupted = child.kill('SIGINT')
        assert.ok(interrupted)

        return
      }

      assert.ok(!child)
      const { cwd, args } = serverCommand(message)

      child = spawn(process.execPath, args, {
        cwd,
        env: { LANG: 'C', TZ: 'UTC' },
        stdio: ['ignore', 'pipe', 'pipe']
      })
      child.on('error', reject)
      for (const stream of ['stdout', 'stderr']) {
        child[stream].on('data', (chunk) =>
          send({ stream, chunk: chunk.toString() })
        )
      }

      child.once('close', (status, signal) => {
        closed = true
        if (!interrupted || status !== 0 || signal !== null) {
          denied.push('Missing clean interrupt')
        }

        const event = { probe: 'loopback-server', pid: child.pid, status }

        commands.push(event)
        send({ event, signal })
      })
    } catch (error) {
      reject(error)
    }
  })
  proc.once('exit', () => {
    if (child && !closed) {
      denied.push('Launcher still running at test exit')
      child.kill('SIGKILL')
    }
  })
}
