import { connect, deadlineGuard } from './process-client.mjs'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import child from 'node:child_process'
import { readSync, writeSync } from 'node:fs'

// Imported publisher functions can also expose CLI adapters. The following
// tests exercise the data APIs only. They must receive no process channel.
const dataOnly = new Set([
  'scripts/__tests__/workspace-automation.test.mjs',
  'apps/asyra-sim/scripts/__tests__/consumer-contract.test.mjs',
  'scripts/__tests__/release-sdk.test.mjs',
  'scripts/__tests__/framework-release-artifacts.test.mjs',
  'scripts/__tests__/cloudflare-project.test.mjs'
])

export function supportedNode(op) {
  const entry = op.args[1]

  if (!op.calls.length) {
    return true
  }

  return (
    Boolean(probesFor(entry)) ||
    (dataOnly.has(entry) && op.calls.every((call) => call.file !== entry))
  )
}

const pages = ['current', 'npm-prefix', 'obsolete']
const allowed = new Map([
  [
    'apps/asyra-design/__tests__/collaboration-server.test.mjs',
    Array.from(
      { length: 31 },
      (_, i) =>
        'collaboration-' +
        ({ 22: 'hold-write', 27: 'hold-close', 29: 'write-error' }[i] ??
          'ordinary')
    )
  ],
  ...[
    ['automation', 'plan', '000000'],
    ['generator', 'generator', '01001'],
    ['editor-managers', 'editor', '11000'],
    ['validation-workspace', 'workspace', '000000']
  ].map(([file, kind, status]) => [
    'scripts/__tests__/release-' + file + '.test.mjs',
    [...status].map((code, i) => ['release', kind, i, code].join(':'))
  ]),
  [
    'scripts/agent-evals/__tests__/engine.test.mjs',
    Array(149).fill('evaluation')
  ],
  [
    'scripts/__tests__/dependency-consumers.test.mjs',
    'init config config add commit branch read diff log quote'
      .split(' ')
      .map((n) => 'consumer-' + n)
  ],
  [
    'apps/asyra-design/test-data/ai-drawing/__tests__/live-test-deadline.test.mjs',
    'idle idle idle idle idle idle detached idle idle leader'
      .split(' ')
      .map((v) => 'deadline-' + v)
  ],
  [
    'apps/asyra-design/test-data/knowledge-evaluation/__tests__/native-provider-proxy.test.mjs',
    'exit state state history history history'
      .split(' ')
      .map((v) => 'native-' + v)
  ],
  [
    'apps/asyra-fieldscope/scripts/__tests__/run-profile-groups.test.mjs',
    'discover:0:0 discover:0:0 discover:0:0 empty:1:0 run:0:3 run:0:1 run:0:1 run:0:1 run:0:2 run:0:3 run:0:3 run:0:1 interrupt:1:1 spawning:0:1 run:0:1 run:0:1 run:0:1 run:0:1 unknown:0:0 run:0:1 invalid:1:0 invalid:1:0 invalid:1:0 invalid:1:0 discover:0:0 discover:0:0 run:0:1'
      .split(' ')
      .map((step) => 'supervisor:profiles:' + step)
  ],
  [
    'apps/asyra-fieldscope/scripts/__tests__/supervise-tests.test.mjs',
    'observe-normal:0:1 observe-failed:0:1 observe-normal:0:1 observe-busy:0:1 observe-normal:0:1 observe-busy:0:1 observe-busy:0:1 observe-descendant:0:1 observe-output:0:1 ordinary:0:0 exclude:2:0 pass:2:0 config:2:0 title:2:0 profiles:0:0 resolve:0:0'
      .split(' ')
      .map((step) => 'supervisor:field:' + step)
  ],
  [
    'apps/asyra-sim/scripts/__tests__/supervise-tests.test.mjs',
    'reject-command:2:0 reject-hard:2:0 reject-idle:2:0 manual:0:0 normal:0:1 missing:1:1 failed:1:1 cancel:1:1 busy:1:1 heartbeat:1:1 progress:1:1 truncated:1:1 late:1:1 descendant:1:1 default:0:0 heavy:0:0 resolve:0:0 init:0:0 budget:1:0'
      .split(' ')
      .map((step) => 'supervisor:sim:' + step)
  ],

  [
    'scripts/__tests__/changeset-all-patch.test.mjs',
    ['version-init', 'version-apply']
  ],
  [
    'scripts/__tests__/create-app-cli.test.mjs',
    [
      'starter-yarn',
      'starter-npm',
      'starter-version',
      'starter-help',
      ...[
        'pnpm',
        'empty',
        'dot',
        'parent',
        'escape',
        'nested',
        'absolute',
        'directory',
        'file',
        'symlink',
        'reserve',
        'bun',
        'install',
        'missing'
      ].map((k) => 'starter-reject-' + k)
    ]
  ],
  ...['design', 'whiteboard'].map((name) => [
    'scripts/__tests__/create-' + name + '-cli.test.mjs',
    ['starter-editor-' + name]
  ]),
  [
    'scripts/__tests__/create-app-archive.test.mjs',
    ['starter-pack', 'starter-extract', 'starter-generate']
  ],
  [
    'apps/asyra-sim/scripts/__tests__/local-server.test.mjs',
    ['loopback-server']
  ],
  [
    'apps/asyra-design/test-data/knowledge-evaluation/__tests__/public-activity.test.mjs',
    ['record-sync']
  ],
  [
    'apps/asyra-design/__tests__/app-environment.test.mjs',
    ['backend-environment']
  ],
  [
    'apps/asyra-design/scripts/__tests__/native-client-admission.test.mjs',
    ['node-version']
  ],
  ['scripts/__tests__/node-runtime-contract.test.mjs', ['yarn-version']],
  ['.github/__tests__/app-cloudflare.test.mjs', pages],
  ['.github/__tests__/site-cloudflare.test.mjs', pages]
])

// Count each observed Git action, including expected negative status codes.
// Caller and command owner check the same immutable contract independently.
const history = new Map([
  [
    'scripts/__tests__/agent-safety-hook.test.mjs',
    {
      init: 8,
      config: 16,
      add: 10,
      commit: 10,
      'rev-parse': 99,
      branch: 24,
      worktree: 8
    }
  ],
  [
    'scripts/__tests__/task-context.test.mjs',
    {
      init: 3,
      config: 6,
      add: 3,
      commit: 3,
      'rev-parse': 3,
      branch: 7,
      'merge-base': 10,
      'merge-base 128': 1,
      show: 3,
      'show 128': 1
    }
  ],
  [
    'apps/asyra-design/test-data/knowledge-evaluation/__tests__/capture-reliability.test.mjs',
    { init: 1, add: 1, 'ls-files': 4 }
  ],
  [
    'scripts/__tests__/framework-release-publisher.test.mjs',
    {
      init: 7,
      config: 14,
      add: 14,
      commit: 14,
      'rev-parse': 44,
      diff: 20,
      'ls-files': 10,
      'ls-tree': 20,
      show: 60,
      'merge-base': 10
    }
  ],
  [
    'scripts/__tests__/release-guidance-squash.test.mjs',
    {
      init: 1,
      config: 2,
      add: 3,
      commit: 4,
      'rev-parse': 41,
      diff: 13,
      'ls-files': 10,
      'ls-tree': 20,
      show: 40,
      'merge-base': 12,
      checkout: 1,
      merge: 1,
      'update-ref': 2,
      'merge-base 1': 12
    }
  ],
  [
    'scripts/__tests__/release-guidance.test.mjs',
    {
      init: 21,
      config: 42,
      add: 59,
      commit: 60,
      'rev-parse': 258,
      diff: 124,
      'ls-files': 63,
      'ls-tree': 140,
      show: 277,
      'merge-base': 60,
      revert: 1
    }
  ],
  [
    'scripts/docs/__tests__/release-update-guidance.test.mjs',
    {
      init: 1,
      config: 2,
      add: 2,
      commit: 2,
      'rev-parse': 5,
      'merge-base': 1,
      diff: 2,
      'ls-tree': 1,
      'ls-files': 2,
      'show 128': 1
    }
  ]
])

export function gitCounts(entry) {
  return structuredClone(history.get(entry))
}

export function probesFor(entry) {
  const counts = history.get(entry)

  return counts
    ? Array(
        Object.values(counts).reduce((total, count) => total + count, 0)
      ).fill('git')
    : allowed.get(entry)
}

export function consumeGit(counts, { action, status }) {
  const key = action + (status ? ' ' + status : '')

  if (!Number.isInteger(counts?.[key]) || counts[key] < 1) {
    throw new Error('Unexpected Git operation - ' + key)
  }

  counts[key]--
}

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

export function guardProbe(emit, probes) {
  if (probes.includes('record-sync')) {
    const open = fs.promises.open

    fs.promises.open = async function (file, flags, mode) {
      const handle = await open(file, flags, mode)

      if (flags === 'ax' && mode === 0o600) {
        handle.sync = async () => {
          const info = await handle.stat({ bigint: true })
          const { event, error } = exchange({
            method: 'sync',
            file: path.relative(process.cwd(), file),
            device: String(info.dev),
            inode: String(info.ino),
            size: String(info.size)
          })

          if (error || !event) {
            return deny()
          }

          emit('probe', event)
        }
      }

      return handle
    }
  }

  function deny() {
    emit('launch', { method: 'unplanned probe' })
    throw new Error('Unplanned process')
  }

  for (const method of [
    'exec',
    'execFile',
    'spawn',
    'fork',
    'spawnSync',
    'execSync'
  ]) {
    child[method] = deny
  }

  child.ChildProcess.prototype.spawn = deny
  const supervisor = probes[0].startsWith('supervisor:')

  if (
    probes.includes('loopback-server') ||
    probes.some((p) => p.startsWith('supervisor:profiles:interrupt:'))
  ) {
    let active = false

    child.spawn = (file, args, options) => {
      if (active) {
        return deny()
      }

      active = true
      const remote = new EventEmitter()

      remote.exitCode = null
      remote.stdout = new EventEmitter()
      remote.stderr = new EventEmitter()
      remote.kill = (signal) => process.send({ action: 'interrupt', signal })

      function receive({ stream, chunk, event, signal, failure }) {
        if (stream) {
          remote[stream].emit('data', chunk)

          return
        }

        process.off('message', receive)
        if (failure) {
          emit('launch', { method: 'rejected server' })
          remote.emit('error', new Error(failure))

          return
        }

        emit('probe', event)
        remote.exitCode = event.status
        remote.emit('exit', event.status, signal)
      }

      process.on('message', receive)
      process.send({ file, args, options })

      return remote
    }
  }

  if (supervisor) {
    const read = fs.readFileSync

    fs.readFileSync = (file, ...args) => {
      if (typeof file === 'string' && file.startsWith('/proc/')) {
        if (
          args.length !== 1 ||
          args[0] !== 'utf8' ||
          process.platform !== 'linux'
        ) {
          return deny()
        }

        const response = exchange({ method: 'process-state', file })

        if (response.missing) {
          throw Object.assign(new Error('Process no longer exists'), {
            code: 'ENOENT'
          })
        }

        if (typeof response.state !== 'string') {
          return deny()
        }

        return response.state
      }

      return read(file, ...args)
    }

    child.spawnSync = (file, args, options = {}) => {
      const answer = exchange({ file, args, options, method: 'spawnSync' })

      if (answer.error || !answer.event) {
        return deny()
      }

      emit('probe', answer.event)

      return { ...answer, status: answer.event.status, pid: answer.event.pid }
    }
  }

  if (probes[0].startsWith('starter-')) {
    child.spawnSync = (file, args, options = {}) => {
      if (
        options.encoding !== 'utf8' ||
        Object.keys(options).some(
          (key) => !['cwd', 'encoding', 'env', 'input'].includes(key)
        ) ||
        (options.env &&
          Object.keys(options.env).some(
            (key) =>
              !['PATH', 'STARTER_APP_TEST_FAIL_AFTER_RESERVE'].includes(key) &&
              !(
                key === 'COREPACK_ENABLE_NETWORK' && options.env[key] === '0'
              ) &&
              options.env[key] !== process.env[key]
          ))
      ) {
        return deny()
      }

      const response = exchange({
        method: 'spawnSync',
        file,
        args,
        cwd: options.cwd ?? process.cwd(),
        input: options.input,
        bin: options.env?.PATH?.split(path.delimiter)[0],
        reserve: options.env?.STARTER_APP_TEST_FAIL_AFTER_RESERVE
      })

      if (!response.event || response.error) {
        return deny()
      }

      emit('probe', response.event)

      return {
        ...response,
        status: response.event.status,
        pid: response.event.pid
      }
    }
  }

  if (probes[0].startsWith('release:')) {
    for (const method of ['spawnSync', 'execFileSync']) {
      child[method] = (file, args, options = {}) => {
        if (options.shell || options.input !== undefined) {
          return deny()
        }

        const response = exchange({ method, file, args, options })

        if (!response.event) {
          return deny()
        }

        emit('probe', response.event)

        return method === 'spawnSync' ? response : response.stdout
      }
    }

    return
  }

  if (probes[0] === 'evaluation') {
    child.execFileSync = deny
    child.spawnSync = (file, args, options) => {
      const response = exchange({ method: 'spawnSync', file, args, options })

      if (!response.event) {
        return deny()
      }

      emit('probe', response.event)

      return response
    }

    return
  }

  if (streamed(probes)) {
    connect(exchange, emit, deny)
    child.execFileSync = deny
    if (probes[0] === 'consumer-init') {
      child.execFileSync = (file, args, options = {}) => {
        if (options.shell || options.input !== undefined) {
          return deny()
        }

        const response = exchange({
          method: 'execFileSync',
          file,
          args,
          cwd: process.cwd()
        })

        if (!response.event) {
          return deny()
        }

        emit('probe', response.event)

        return options.encoding ? response.stdout : Buffer.from(response.stdout)
      }
    }

    if (probes[0].startsWith('deadline-')) {
      deadlineGuard(exchange, emit, deny)
    }

    return
  }

  child.execFileSync = (file, args, options = {}) => {
    if (options.shell || options.input !== undefined) {
      return deny()
    }

    const { error, event, stdout, stderr } = exchange({
      method: 'execFileSync',
      file,
      args,
      cwd: options.cwd ?? process.cwd(),
      source: options.env?.SOURCE_SHA
    })

    if (error || !event) {
      return deny()
    }

    emit('probe', event)
    if (event.status !== 0) {
      throw Object.assign(new Error(stderr), {
        status: event.status,
        stdout,
        stderr
      })
    }

    return options.encoding ? stdout : Buffer.from(stdout)
  }
}

export function streamed(probes) {
  return /^(native|deadline|consumer|collaboration)-/.test(probes?.[0])
}
