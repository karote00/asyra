import { collaborationFixture } from './collaboration-fixture.mjs'
import { consumerFixture } from './consumer-fixture.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { producerFixture, inspectProducer } from './deadline-fixture.mjs'
import { nativeFixture } from './native-fixture.mjs'

export function processBroker(root, commands, denied, toolRoot) {
  const consumer = consumerFixture()
  const finished = []
  const inspections = []
  const owned = new Set()
  const running = new Map()
  let exited = false

  function reject(error) {
    denied.push(error.message.slice(0, 320))
    for (const proc of running.values()) {
      proc.kill('SIGKILL')
    }
  }

  function launch(parent, probe, spec, done) {
    const { file, args, options, nested, producer } = spec
    const proc = spawn(file, args, {
      env: { LANG: 'C', TZ: 'UTC' },
      ...options
    })
    const { pid } = proc

    assert.ok(Number.isSafeInteger(pid) && pid > 1)
    running.set(pid, proc)
    if (parent === root) {
      owned.add(pid)
    }

    function send(data) {
      if (parent.connected) {
        parent.send({ pid, ...data }, (error) => {
          if (error && parent.connected) {
            reject(error)
          }
        })
      }
    }

    const collaboration = probe.startsWith('collaboration-')
    let shutdown = false

    function control(message) {
      if (message.pid !== pid) {
        return
      }

      try {
        switch (message.action) {
          case 'input': {
            assert.ok(collaboration)
            const line = Buffer.from(message.data, 'base64').toString()

            if (probe === 'collaboration-hold-write') {
              assert.equal(line, 'release\n')
            } else {
              assert.equal(probe, 'collaboration-hold-close')
              assert.match(line, /^(?:hold-close|release-close):[\w-]+\n$/)
            }

            proc.stdin.write(line)
            break
          }

          case 'signal':
            if (collaboration) {
              assert.ok(!shutdown && message.data === 'SIGTERM')
              shutdown = true
            }

            assert.ok(['SIGKILL', 'SIGINT', 'SIGTERM'].includes(message.data))
            proc.kill(message.data)
            break
          case 'message':
            assert.equal(probe, 'deadline-leader')
            assert.equal(message.data, 'exit')
            proc.send('exit')
            break
          case 'end':
            proc.stdin.end()
            break
          default:
            throw Error('Unexpected fixture input')
        }
      } catch (error) {
        reject(error)
      }
    }

    parent.on('message', control)
    for (const stream of ['stdout', 'stderr']) {
      proc[stream]?.on('data', (chunk) =>
        send({ stream, data: chunk.toString('base64') })
      )
    }

    proc.stdin?.on('error', (error) => {
      if (error.code !== 'EPIPE') {
        reject(error)
      }
    })
    proc.on('error', reject)
    let child

    if (producer) {
      proc.on('message', (data) => {
        try {
          assert.ok(
            !child && Number.isSafeInteger(data) && data > 1 && !owned.has(data)
          )
          child = { pid: data }
          owned.add(data)
          descendants.add(data)
          send({ stream: 'ipc', data })
        } catch (error) {
          reject(error)
        }
      })
    }

    if (nested) {
      const channel = proc.stdio[4]

      createInterface({ input: channel, crlfDelay: Infinity }).on(
        'line',
        (line) => {
          try {
            assert.ok(!child && !denied.length)
            const event = launch(
              proc,
              probe,
              nested(JSON.parse(line)),
              (result) => {
                child = result
              }
            )

            child = { pid: event.pid }
            channel.write(JSON.stringify({ event }) + '\n')
          } catch (error) {
            channel.write('{"error":true}\n')
            reject(error)
          }
        }
      )
    }

    proc.on('close', (code, signal) => {
      if (collaboration && !shutdown) {
        reject(Error('Server exited before shutdown'))
      }

      running.delete(pid)
      parent.off('message', control)
      done({ pid, code, signal, ...(child ? { child } : {}) })
      send({ code, signal })
    })

    return { pid, probe }
  }

  const deadline = () => commands[0]?.probe.startsWith('deadline-')

  function route(request, probe) {
    if (deadline() && ['inspect', 'kill'].includes(request.method)) {
      const answer = inspectProducer(request, owned, inspections)

      if (
        request.method === 'kill' &&
        request.signal === 'SIGKILL' &&
        answer.ok
      ) {
        descendants.delete(request.pid)
        if (
          request.pid < 0 &&
          commands.some(
            (c) => c.probe === 'deadline-leader' && c.pid === -request.pid
          )
        ) {
          const child = finished.find((r) => r?.pid === -request.pid)?.child

          if (child) {
            descendants.delete(child.pid)
          }
        }
      }

      return answer
    }

    assert.ok(!exited && probe && !denied.length)
    if (probe.startsWith('consumer-')) {
      const plan = consumer(probe, request)
      const index = commands.length

      if (plan.event) {
        commands.push(plan.event)
        finished[index] = { pid: plan.event.pid, code: 0, signal: null }

        return plan
      }

      const event = launch(root, probe, plan, (result) => {
        finished[index] = result
      })

      commands.push(event)

      return { event }
    }

    assert.equal(request.method, 'spawn')
    if (probe.startsWith('collaboration-')) {
      const spec = collaborationFixture(probe, request, toolRoot)
      const index = commands.length
      const event = launch(root, probe, spec, (result) => {
        finished[index] = result
      })

      commands.push(event)

      return { event }
    }

    const spec = probe.startsWith('deadline-')
      ? producerFixture(probe, request)
      : nativeFixture(probe, request)
    const index = commands.length
    const event = launch(root, probe, spec, (result) => {
      finished[index] = result
    })

    commands.push(event)

    return { event }
  }

  const descendants = new Set()

  function cleanup() {
    for (const pid of descendants) {
      try {
        process.kill(pid, 'SIGKILL')
      } catch (error) {
        if (error.code !== 'ESRCH') {
          reject(error)
        }
      }
    }

    descendants.clear()
    for (const proc of running.values()) {
      proc.kill('SIGKILL')
    }
  }

  root.on('message', (message) => {
    if (!deadline() || message.action !== 'settle') {
      return
    }

    if (!message.success) {
      cleanup()
    }
  })
  root.once('exit', () => {
    exited = true
    if (running.size) {
      reject(Error('Unfinished fixture processes'))
    }

    cleanup()
  })

  return { route, finished, inspections }
}
