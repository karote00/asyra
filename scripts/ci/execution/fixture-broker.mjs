import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import fs from 'node:fs'
import { probesFor } from './node-probes.mjs'
import { fixtureCommand } from './fixture-command.mjs'

const { args, env } = JSON.parse(fs.readFileSync(0, 'utf8'))
const probes = probesFor(args.at(-1))
const commands = []
const denied = []
const proc = spawn(process.execPath, args, {
  env,
  stdio: ['ignore', 'inherit', 'inherit', 3, 'pipe']
})
const channel = proc.stdio[4]
const input = createInterface({ input: channel, crlfDelay: Infinity })

input.on('line', (line) => {
  try {
    if (denied.length || commands.length >= probes.length) {
      throw new Error('Unplanned process')
    }

    const response = fixtureCommand(probes[commands.length], JSON.parse(line))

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
