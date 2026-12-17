import { releaseFixture } from './release-fixture.mjs'
import { evaluationFixture } from './evaluation-fixture.mjs'
import { processBroker } from './process-broker.mjs'
import {
  interruptSupervisor,
  runSupervisor,
  processState
} from './supervisor-fixture.mjs'
import { versionFixture } from './version-fixture.mjs'
import { generatorFixture } from './generator-fixture.mjs'
import { serveFixture } from './server-fixture.mjs'
import { syncRecording } from './record-sync.mjs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import fs from 'node:fs'
import { gitFixture } from './fixture-git.mjs'
import { probesFor, gitCounts, streamed } from './node-probes.mjs'
import { fixtureCommand } from './fixture-command.mjs'

const { args, env } = JSON.parse(fs.readFileSync(0, 'utf8'))
const probes = probesFor(args.at(-1))
const git = gitFixture(gitCounts(args.at(-1)))
const generator = generatorFixture()
const version = versionFixture(env.TOOL_ROOT)
const commands = []
const denied = []
const server = probes.includes('loopback-server')
const interrupt = probes.some((p) =>
  p.startsWith('supervisor:profiles:interrupt:')
)
const proc = spawn(process.execPath, args, {
  env,
  stdio: [
    'ignore',
    'inherit',
    'inherit',
    3,
    'pipe',
    ...(server || interrupt || streamed(probes) ? ['ipc'] : [])
  ]
})

if (interrupt) {
  interruptSupervisor(proc, probes, commands, denied)
}

if (server) {
  serveFixture(proc, commands, denied)
}

const stream = streamed(probes)
  ? processBroker(proc, commands, denied, env.TOOL_ROOT)
  : null
const channel = proc.stdio[4]
const input = createInterface({ input: channel, crlfDelay: Infinity })

const evaluate = evaluationFixture()

input.on('line', async (line) => {
  try {
    const request = JSON.parse(line)

    if (stream && !denied.length) {
      channel.write(
        JSON.stringify(stream.route(request, probes[commands.length])) + '\n'
      )

      return
    }

    if (
      request.method === 'process-state' &&
      process.platform === 'linux' &&
      !denied.length
    ) {
      channel.write(
        JSON.stringify(processState(request, commands.at(-1))) + '\n'
      )

      return
    }

    if (server || denied.length || commands.length >= probes.length) {
      throw new Error('Unplanned process')
    }

    const probe = probes[commands.length]
    let response

    if (probe.startsWith('release:')) {
      response = await releaseFixture(probe, request, env.TOOL_ROOT)
    } else if (probe === 'evaluation') {
      response = await evaluate(request)
    } else if (probe.startsWith('supervisor:')) {
      response = runSupervisor(probe, request)
    } else if (probe.startsWith('version-')) {
      response = version(probe, request)
    } else if (probe.startsWith('starter-')) {
      response = generator(probe, request)
    } else if (probe === 'record-sync') {
      response = syncRecording(request)
    } else if (probe === 'git') {
      response = git(request)
    } else {
      response = fixtureCommand(probe, request)
    }

    commands.push(response.event)
    channel.write(JSON.stringify(response) + '\n')
  } catch (error) {
    denied.push(error.message.slice(0, 500))
    if (probes[0].startsWith('collaboration-')) {
      // A failed launch can leave listeners opened by the current test.
      // Terminate only this private runner. Its broker reaps the children.
      proc.kill('SIGKILL')
    } else {
      channel.write('{"error":true}\n')
    }
  }
})
proc.on('close', (code, signal) => {
  if (stream) {
    process.once('beforeExit', () =>
      fs.writeFileSync(
        4,
        JSON.stringify({
          pid: proc.pid,
          code,
          signal,
          commands,
          denied,
          finished: stream.finished,
          inspections: stream.inspections
        })
      )
    )

    return
  }

  fs.writeFileSync(
    4,
    JSON.stringify({ pid: proc.pid, code, signal, commands, denied })
  )
})
