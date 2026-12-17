import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
const idle = 'setInterval(() => {}, 1000)'

export function producerFixture(probe, request) {
  const leader = probe === 'deadline-leader'
  const nested = leader || probe === 'deadline-detached'
  const program = nested
    ? `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { ${leader ? '' : 'detached: true, '}stdio: 'ignore' });
    process.send(child.pid);
    ${leader ? "process.on('message', () => process.exit(0));" : idle + ';'}
  `
    : idle
  // Use the broker's fixed program. Never execute source supplied by the test.
  const args = ['-e', program]
  const options = {
    detached: true,
    stdio: nested ? ['ignore', 'ignore', 'ignore', 'ipc'] : 'ignore'
  }

  assert.deepEqual(request, {
    method: 'spawn',
    file: process.execPath,
    args,
    options
  })

  return { file: process.execPath, args, options, producer: nested }
}

export function inspectProducer(request, owned, inspections) {
  if (request.method === 'kill') {
    const { pid, signal } = request

    assert.ok(
      Number.isSafeInteger(pid) &&
        owned.has(Math.abs(pid)) &&
        [0, 'SIGKILL'].includes(signal)
    )
    try {
      return { ok: process.kill(pid, signal) }
    } catch (error) {
      if (error.code === 'ESRCH') {
        return { missing: true }
      }

      throw error
    }
  }

  const { args, options } = request
  const list = args[0] === '-axo'
  const group = args[1] === 'pgid='
  const pid = list ? null : Number(args[3])

  assert.ok(list || owned.has(pid))
  assert.deepEqual(request, {
    method: 'inspect',
    file: 'ps',
    args: list
      ? ['-axo', 'pid=,ppid=,pgid=']
      : ['-o', group ? 'pgid=' : 'lstart=', '-p', String(pid)],
    options: group ? { encoding: 'utf8' } : { encoding: 'utf8', timeout: 2000 }
  })
  const result = spawnSync('/bin/ps', args, { ...options, env: { LANG: 'C' } })

  assert.ok(
    !result.error &&
      !result.signal &&
      (result.status === 0 || (!list && result.status === 1))
  )
  const field = group ? 'group' : 'identity'

  inspections.push({
    pid,
    action: list ? 'list' : field,
    process: result.pid,
    code: result.status
  })
  if (result.status) {
    return { missing: true }
  }

  if (!list) {
    return { stdout: result.stdout }
  }

  return {
    stdout: result.stdout
      .split('\n')
      .filter((line) => owned.has(Number(line.trim().split(/\s+/)[0])))
      .join('\n')
  }
}
