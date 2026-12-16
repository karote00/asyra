import { versionFixture } from './version-fixture.mjs'
import { generatorFixture } from './generator-fixture.mjs'
import { serveFixture } from './server-fixture.mjs'
import { syncRecording } from './record-sync.mjs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import fs from 'node:fs'
import { gitFixture } from './fixture-git.mjs'
import { probesFor, gitCounts } from './node-probes.mjs'
import { fixtureCommand } from './fixture-command.mjs'

const { args, env } = JSON.parse(fs.readFileSync(0, 'utf8'))
const probes = probesFor(args.at(-1))
const git = gitFixture(gitCounts(args.at(-1)))
const generator = generatorFixture()
const version = versionFixture(env.TOOL_ROOT)
const commands = []
const denied = []
const server = probes.includes('loopback-server')
const proc = spawn(process.execPath, args, {
  env,
  stdio: ['ignore', 'inherit', 'inherit', 3, 'pipe', ...(server ? ['ipc'] : [])]
})

if (server) {
  serveFixture(proc, commands, denied)
}

const channel = proc.stdio[4]
const input = createInterface({ input: channel, crlfDelay: Infinity })

input.on('line', (line) => {
  try {
    if (server || denied.length || commands.length >= probes.length) {
      throw new Error('Unplanned process')
    }

    const probe = probes[commands.length]
    const request = JSON.parse(line)
    let response

    if (probe.startsWith('version-')) {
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
    channel.write('{"error":true}\n')
  }
})
proc.on('close', (code, signal) => {
  fs.writeFileSync(
    4,
    JSON.stringify({ pid: proc.pid, code, signal, commands, denied })
  )
})
