import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fixtureOwner } from './vitest-fixture.mjs'

const { events, perform } = fixtureOwner(process.env.TEST_FIXTURE)
const denied = []
const child = spawn(process.execPath, process.argv.slice(2), {
  stdio: [0, 1, 2, 3, 'pipe']
})
const channel = child.stdio[4]

createInterface({ input: channel }).on('line', (line) => {
  try {
    const result = perform(JSON.parse(line))

    channel.write(JSON.stringify(result) + '\n')
  } catch (error) {
    denied.push(error.message.slice(0, 300))
    channel.write('{"denied":true}\n')
  }
})
child.on('close', (code) => {
  fs.writeFileSync(
    4,
    JSON.stringify({ pid: process.pid, child: child.pid, events, denied })
  )
  process.exitCode = code ?? 1
})
