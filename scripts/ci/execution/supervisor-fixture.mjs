import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import programs from './supervisor-programs.json' with { type: 'json' }

function hash(data) {
  return createHash('sha256').update(data).digest('hex')
}

function owned(name, root) {
  const resolved = path.resolve(name)

  assert.ok(resolved === root || resolved.startsWith(root + '/'))
  assert.equal(fs.realpathSync(resolved), resolved)

  return resolved
}

function profileEnvironment(args, policy, app, proof) {
  const folder = owned(args[3], app)

  if (folder === app) {
    assert.equal(args.length, 4)

    return
  }

  assert.match(
    path.relative(app, folder),
    /^\.artifacts\/profile-group-runner-tests\/fixture-\w{6}$/
  )
  if (policy.limit === 0) {
    return
  }

  const file = owned(args[4], folder)

  assert.equal(file, path.join(folder, 'fake-supervisor.py'))
  assert.equal(hash(fs.readFileSync(file)), proof.child)
  const env = JSON.parse(args[5])
  const accepted = {
    CI: 'true',
    LANG: 'C',
    TZ: 'UTC',
    PROFILE_GROUP_MODE: env.PROFILE_GROUP_MODE
  }

  assert.match(
    env.PROFILE_GROUP_MODE,
    /^(?:pass|error|incomplete|wrong-selection|source-incomplete|remaining-incomplete|remaining-error|malformed|wait)$/
  )
  for (const [key, name] of Object.entries({
    RECORD: 'record.jsonl',
    STARTED: 'started',
    CLEANED: 'cleaned',
    CHILD_PID: 'child-pid'
  })) {
    const field = 'PROFILE_GROUP_' + key

    if (field in env) {
      accepted[field] = path.join(folder, name)
    }
  }

  assert.deepEqual(env, accepted)
  policy.fixture = file
  policy.environment = env
}

function prepare(probe, { file, args, method, options }) {
  assert.equal(file, 'python3')
  const [, family, name, expected, count] = probe.split(':')
  const proof = programs[family]
  const policy = { limit: Number(count) }
  const sim = family === 'sim'
  const app = path.resolve(sim ? 'apps/asyra-sim' : 'apps/asyra-fieldscope')
  const script = path.join(
    app,
    'scripts',
    family === 'profiles' ? 'run-profile-groups.py' : 'supervise-tests.py'
  )
  const cwd = owned(options.cwd ?? process.cwd(), process.cwd())
  const env = { CI: 'true', LANG: 'C', TZ: 'UTC' }
  const sync = name !== 'interrupt'

  assert.equal(method, sync ? 'spawnSync' : 'spawn')
  if (sync) {
    assert.equal(options.encoding, 'utf8')
    assert.ok(
      Object.keys(options).every((key) =>
        ['cwd', 'encoding', 'timeout', 'env'].includes(key)
      )
    )
    assert.ok([undefined, 5000, 10000].includes(options.timeout))
  } else {
    assert.deepEqual(options, { cwd: app + '/', stdio: 'pipe' })
  }

  assert.ok(
    args.every((value) => typeof value === 'string' && !value.includes('\0'))
  )
  if (sim && ['init', 'budget'].includes(name)) {
    assert.match(
      path.relative(app, path.dirname(cwd)),
      /^\.artifacts\/consumer-tests\/fresh-ci-\w{6}\/apps$/
    )
    assert.equal(path.basename(cwd), path.basename(app))
    const clone = owned(args[0], cwd)

    assert.deepEqual(args, [
      path.join(cwd, 'scripts/supervise-tests.py'),
      ...(name === 'init' ? ['--init-ci'] : [])
    ])
    assert.deepEqual(fs.readFileSync(clone), fs.readFileSync(script))
    assert.match(options.env.TEST_JOB_DEADLINE_MS, /^\d{13}$/)
    Object.assign(env, {
      TEST_JOB_DEADLINE_MS: options.env.TEST_JOB_DEADLINE_MS,
      TEST_CLEANUP_MS: '60000',
      TEST_IDLE_MS: '120000',
      CI: name === 'init' ? 'true' : ''
    })
    assert.deepEqual(options.env, env)
  } else {
    assert.ok([process.cwd(), app].includes(cwd))
    assert.equal(options.env, undefined)
    if (args[0] === '-c') {
      const label = name.startsWith('observe-') ? 'observe' : name
      const program = sim && policy.limit === 1 ? proof.exercise : proof[label]

      assert.equal(hash(args[1]), program)
      assert.equal(args[2], script)
      if (family === 'profiles') {
        profileEnvironment(args, policy, app, proof)
      } else if (sim && policy.limit === 1) {
        policy.node = JSON.parse(args[3])
        assert.equal(policy.node[3], name)
        assert.deepEqual(
          args.slice(4),
          name === 'late' ? ['250', '500'] : ['3000', '1000']
        )
      } else if (name.startsWith('observe-')) {
        assert.equal(
          owned(args[5], app),
          path.join(app, '.artifacts/supervisor-tests')
        )
        assert.ok(['1000', '250'].includes(args[4]))
        assert.ok(['128', '4096', '67108864'].includes(args[6]))
        assert.equal(args[7], name.slice('observe-'.length))
        policy.node = JSON.parse(args[3])
        assert.equal(args.length, 9)
        assert.equal(policy.node[3], args[7])
      } else {
        for (const value of args.slice(3)) {
          owned(value, app)
        }
      }
    } else if (sim) {
      const flags = {
        'reject-command': ['--oracle-command', '[]'],
        'reject-hard': ['--hard-stop-ms', '1000'],
        'reject-idle': ['--idle-ms', '1000']
      }

      assert.deepEqual(args, [script, ...flags[name]])
    } else {
      const flag = {
        exclude: '--exclude',
        pass: '--passWithNoTests',
        config: '--config',
        title: '--testNamePattern'
      }[name]

      assert.deepEqual(args, [script, flag, 'value'])
    }

    if (policy.node) {
      assert.deepEqual(policy.node, [
        process.execPath,
        '-e',
        policy.node[2],
        policy.node[3]
      ])
      assert.equal(hash(policy.node[2]), proof.child)
    }
  }

  // The isolated environment has no PATH. A bare argv[0] can leave
  // sys.executable empty when a profile starts its own supervisor on Linux.
  const executable = '/usr/bin/python3'
  const command = [
    '-I',
    '-S',
    '-B',
    path.join(import.meta.dirname, 'supervisor-guard.py'),
    JSON.stringify(policy),
    ...args
  ]
  const setup = {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
    ...(options.timeout ? { timeout: options.timeout } : {})
  }

  return {
    executable,
    command,
    setup,

    accept(pid, status, journal, stderr) {
      const children = journal.trim().split('\n').filter(Boolean).map(Number)

      assert.ok(
        children.every((v) => Number.isSafeInteger(v) && v > 0),
        'Rejected nested command'
      )
      assert.equal(
        children.length,
        policy.limit,
        probe + ' ' + stderr.slice(-260)
      )
      assert.equal(status, Number(expected), probe + ' ' + stderr.slice(-280))

      return { pid, status, probe, children, executable }
    }
  }
}

export function runSupervisor(probe, request) {
  const { executable, command, setup, accept } = prepare(probe, request)
  const result = spawnSync(executable, command, setup)

  if (result.error) {
    throw result.error
  }

  const { pid, status, stdout, stderr, output } = result
  const event = accept(pid, status, output[3], stderr)

  if (policyDescendant(request.args)) {
    const result = JSON.parse(stdout)
    const descendant = probe.startsWith('supervisor:sim:')
      ? result.lastReceipt.descendantPid
      : Number(result.consoleTail.match(/descendant:(\d+)/)?.[1])

    assert.ok(Number.isSafeInteger(descendant) && descendant > 0)
    event.descendant = descendant
  }

  return { stdout, stderr, event }
}

export function interruptSupervisor(proc, probes, commands, denied) {
  let child
  let stopped = false

  function reject(error) {
    denied.push(error.message.slice(0, 330))
    if (child && child.exitCode === null) {
      child.kill('SIGTERM')
    }

    if (proc.connected) {
      proc.send({ failure: 'Rejected profile fixture' })
    }
  }

  proc.on('message', (message) => {
    try {
      if (message.action === 'interrupt') {
        assert.deepEqual(message, { action: 'interrupt', signal: 'SIGTERM' })
        assert.ok(child && !stopped)
        stopped = child.kill('SIGTERM')

        return
      }

      const probe = probes[commands.length]

      assert.equal(probe, 'supervisor:profiles:interrupt:1:1')
      assert.ok(!child && !denied.length)
      const { executable, command, setup, accept } = prepare(probe, {
        ...message,
        method: 'spawn'
      })

      child = spawn(executable, command, setup)
      let journal = '',
        errors = ''

      child.stdout.resume()
      child.stderr.on('data', (chunk) => {
        errors = (errors + chunk).slice(-560)
      })
      child.stdio[3].on('data', (chunk) => {
        journal += chunk
      })
      child.on('error', reject)
      child.on('close', (code, signal) => {
        try {
          assert.ok(stopped)
          const event = accept(child.pid, code, journal, errors)

          commands.push(event)
          if (proc.connected) {
            proc.send({ event, signal })
          }
        } catch (error) {
          reject(error)
        }
      })
    } catch (error) {
      reject(error)
    }
  })
  proc.once('exit', () => {
    if (child && child.exitCode === null) {
      reject(Error('Profile still active'))
    }
  })
}

function policyDescendant(args) {
  return (
    args[0] === '-c' &&
    args[3]?.startsWith('[') &&
    JSON.parse(args[3])[3] === 'descendant'
  )
}

export function processState(
  request,
  last,
  read = (file) => fs.readFileSync(file, 'utf8')
) {
  assert.ok(
    last?.probe?.startsWith('supervisor:') &&
      Number.isSafeInteger(last.descendant) &&
      last.descendant > 0
  )
  const file = '/proc/' + last.descendant + '/stat'

  assert.deepEqual(request, { method: 'process-state', file })
  try {
    return { state: read(file) }
  } catch (error) {
    if (error.code === 'ENOENT') {
      return { missing: true }
    }

    throw error
  }
}
