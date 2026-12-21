import { evaluationProof } from './evaluation-proof.mjs'
import { verifyProcesses } from './process-proof.mjs'
import { verifyRegistrations } from './registrations.mjs'
import {
  streamed,
  supportedNode,
  probesFor,
  gitCounts,
  consumeGit
} from './node-probes.mjs'
import { isolatedTree } from './materialize.mjs'
import { nodeGrants, permissions, linkPackages } from './grants.mjs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import assert from 'node:assert/strict'
import { safePath } from '../planning/paths.mjs'
import { dedicatedSource } from '../operations/boundary.mjs'

import fs from 'node:fs'

function materializeProfileNames(op, cwd) {
  assert.ok(op.profileNames.length)
  const scope = 'apps/asyra-fieldscope'

  assert.ok(
    [
      scope + '/scripts/__tests__/supervise-tests.test.mjs',
      scope + '/scripts/__tests__/run-profile-groups.test.mjs'
    ].includes(op.args[1])
  )
  // Python selection resolves names and file kinds only. No profile or
  // installed runner bytes are read, transferred or executable.
  const markers = [...op.profileNames]

  if (op.args[1].endsWith('/supervise-tests.test.mjs')) {
    markers.push('node_modules/vitest/vitest.mjs')
  }

  for (const name of markers) {
    assert.ok(
      safePath(name) &&
        (name === 'node_modules/vitest/vitest.mjs' ||
          (name.startsWith(scope + '/src/') &&
            name.endsWith('.profile.test.ts')))
    )
    const target = path.join(cwd, name)

    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, '', { flag: 'wx', mode: 0 })
  }
}

const harness = fileURLToPath(new URL('./node-child.mjs', import.meta.url))

export function runNode(entry, inputs) {
  return launch(entry, inputs)
}

export function isolatedNode(op, source, parent, tools, archive) {
  assert.equal(op.runner, 'node')
  assert.deepEqual(op.args, ['--test', op.args[1]])
  if (!op.tools.length) {
    assert.equal(tools, undefined)
  }

  return isolatedTree({ op, source, parent }, (area) => {
    if (op.profileNames) {
      materializeProfileNames(op, area.cwd)
    }

    area.options = []
    if (op.needs?.length) {
      assert.ok(archive && op.mounts?.length, 'Missing build store')
      archive.mount(op, area)
      if (!op.tools.length) {
        linkPackages(area)
      }
    }

    if (op.tools.length) {
      nodeGrants(op, tools, area, area.options)
    }

    return launch(op.args[1], op.inputs, area)
  })
}

function launch(entry, inputs, area) {
  const cwd = area?.cwd ?? process.cwd()

  assert.ok(inputs.includes(entry) && !entry.startsWith('-'))
  const grants = []

  for (const file of inputs) {
    assert.ok(
      safePath(file) && !dedicatedSource(file) && !/[*,]/.test(file),
      'Invalid source grant - ' + file
    )
    grants.push('--allow-fs-read=' + path.resolve(cwd, file))
  }

  if (area) {
    grants.length = 0
    grants.push(
      '--allow-fs-read=' + cwd,
      ...area.writable.map((dir) => '--allow-fs-write=' + dir)
    )
  }

  if (area) {
    grants.push(...area.options)
  }

  const probes = probesFor(entry)

  grants.push(
    '--allow-fs-read=' +
      fileURLToPath(new URL('./process-client.mjs', import.meta.url))
  )
  if (probes?.[0].startsWith('deadline-')) {
    grants.push(
      '--allow-worker',
      '--allow-fs-read=' +
        fileURLToPath(new URL('./deadline-preload.mjs', import.meta.url))
    )
  }

  if (probes) {
    assert.ok(area)
    if (probes.includes('node-version')) {
      grants.push('--allow-fs-read=' + process.execPath)
    }
  }

  grants.push(
    '--allow-fs-read=' +
      fileURLToPath(new URL('./node-probes.mjs', import.meta.url)),
    '--allow-fs-read=' +
      fileURLToPath(new URL('./exchange.mjs', import.meta.url))
  )
  grants.push(
    '--allow-fs-read=' +
      fileURLToPath(new URL('./prettier-worker.mjs', import.meta.url)),
    '--allow-fs-read=' +
      fileURLToPath(new URL('./vtracer-worker.mjs', import.meta.url))
  )
  const args = [
    '--permission',
    '--allow-fs-read=' + harness,
    ...grants,
    harness,
    entry
  ]
  const env = { TZ: 'UTC', LANG: 'C', CI: 'true', ...area?.env }
  const broker = fileURLToPath(new URL('./fixture-broker.mjs', import.meta.url))
  const launched = spawnSync(process.execPath, probes ? [broker] : args, {
    cwd,
    ...(probes
      ? {
          env: { PATH: process.env.PATH, HOME: process.env.HOME },
          input: JSON.stringify({ args, env }),
          stdio: ['pipe', 'pipe', 'pipe', 'pipe', 'pipe']
        }
      : { env, stdio: ['ignore', 'pipe', 'pipe', 'pipe'] }),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  })

  if (launched.error) {
    throw launched.error
  }

  let metadata

  if (probes) {
    assert.equal(launched.status, 0, launched.stderr.slice(-600))
    metadata = JSON.parse(launched.output[4])
  }

  const records = launched.output[3].trimEnd()

  return {
    pid: launched.pid,
    code: launched.status,
    signal: launched.signal,
    ...(metadata
      ? {
          pid: metadata.pid,
          code: metadata.code,
          signal: metadata.signal,
          broker: {
            pid: launched.pid,
            commands: metadata.commands,
            ...(streamed(probes)
              ? {
                  finished: metadata.finished,
                  inspections: metadata.inspections
                }
              : {}),
            denied: metadata.denied
          }
        }
      : {}),
    stderr: launched.stderr,
    stdout: launched.stdout,
    events: records ? records.split('\n').map((line) => JSON.parse(line)) : []
  }
}

export function verifyNode(op, result, tools) {
  const { events, pid, code, signal } = result

  assert.equal(op.runner, 'node')
  if (op.calls) {
    assert.ok(supportedNode(op), 'Unknown process contract - ' + op.id)
  }

  if (result.broker?.denied?.length) {
    const next = probesFor(op.args[1])?.[result.broker.commands.length]

    throw new Error(
      [op.id, 'rejected fixture', next, result.broker.denied[0]]
        .filter(Boolean)
        .join(' - ')
    )
  }

  assert.equal(code, 0, result.stderr?.slice(-800))
  assert.equal(signal, null)
  assert.deepEqual(events[0], {
    type: 'start',
    pid,
    entry: op.args[1],
    restriction: 'node-permission',
    ...(tools ? { tools: tools.key } : {})
  })
  assert.deepEqual(events.at(-1), { type: 'end', pid })
  const reads = new Set()
  const started = new Map()
  const passed = new Set()
  const grants = permissions(op.tools, op.thread)
  const threads = []
  const probes = []
  const expected = probesFor(op.args[1])
  const evaluation =
    expected?.[0] === 'evaluation' ? evaluationProof(op.args[1]) : null
  const deadlineThreads = new Set()
  const counts = gitCounts(op.args[1])
  const addons = new Set()
  let compiler = false
  let summary

  for (const event of events.slice(1, -1)) {
    const { type, testId, file, kind } = event

    if (type === 'access') {
      const scratch = op.scratch?.some(
        (dir) => file === dir || file.startsWith(dir + '/')
      )

      if (scratch) {
        continue
      }

      assert.ok(
        ['read', 'listing', 'probe', 'module'].includes(kind),
        'Unexpected ' + kind + ' - ' + file
      )
      if (
        tools &&
        (file === 'node_modules' || file.startsWith('node_modules/'))
      ) {
        assert.ok(safePath(file) && !dedicatedSource(file))
        continue
      }

      if (tools && Object.hasOwn(grants.runtimeFiles, file)) {
        assert.equal(
          kind,
          grants.runtimeFiles[file],
          'Unexpected runtime access - ' + file
        )
        continue
      }

      if (kind === 'module') {
        assert.ok(
          !op.typeSources?.includes(file),
          'Executed compiler input - ' + file
        )
      }

      if (
        op.materials?.some(
          (m) => m.path === file && op.mounts?.includes(m.producer)
        ) ||
        op.mounts?.some((id) => file.startsWith(id.slice(6) + '/dist/'))
      ) {
        assert.ok(safePath(file) && !dedicatedSource(file))
        reads.add(file)
        continue
      }

      const observed =
        kind === 'probe' &&
        (op.presence?.includes(file) || op.absent?.includes(file))
      const directory =
        ['probe', 'listing'].includes(kind) &&
        (op.directories?.some(
          (d) =>
            d.path === file ||
            (d.members.includes(path.basename(file) + '/') &&
              d.path === path.dirname(file))
        ) ||
          [...op.inputs, ...(op.presence ?? [])].some((item) =>
            item.startsWith(file + '/')
          ))

      assert.ok(
        observed ||
          directory ||
          op.inputs.includes(file) ||
          (kind === 'probe' && !file),
        'Unexpected ' + kind + ' - ' + file
      )
      if (op.inputs.includes(file)) {
        reads.add(file)
      }
    } else if (type === 'probe') {
      const probe =
        expected?.[probes.filter((p) => p.runner !== 'fixture-child').length]

      assert.ok(
        probe &&
          event.pid !== pid &&
          Number.isSafeInteger(event.pid) &&
          event.pid > 0
      )
      if (probe.startsWith('release:')) {
        const [, name, index, status] = probe.split(':')
        const steps = []

        if (name === 'editor' && Number(index) >= 2) {
          if (index !== '4') {
            steps.push('--version')
          }

          steps.push('install')
        }

        assert.deepEqual(event, {
          type,
          probe,
          pid: event.pid,
          status: Number(status),
          actions: steps.map((kind, i) => ({ kind, pid: event.actions[i].pid }))
        })
        probes.push({ probe, pid: event.pid })
        for (const action of event.actions) {
          assert.ok(Number.isSafeInteger(action.pid) && action.pid > 0)
          probes.push({ runner: 'fixture-child', pid: action.pid })
        }

        continue
      }

      if (evaluation) {
        assert.equal(event.probe, probe)
        evaluation.accept(event)
        probes.push(
          { probe, pid: event.pid },
          ...event.actions
            .slice(1)
            .map((a) => ({ runner: 'fixture-child', pid: a.pid }))
        )
        continue
      }

      if (streamed(expected)) {
        assert.deepEqual(event, { type, probe, pid: event.pid })
        probes.push({ probe, pid: event.pid })
        continue
      }

      if (probe === 'git') {
        assert.ok(
          typeof event.action === 'string' &&
            /^[a-z-]+$/.test(event.action) &&
            Number.isSafeInteger(event.status)
        )
        consumeGit(counts, event)
      }

      const supervisor = probe.startsWith('supervisor:')
      const descendant =
        probe.startsWith('supervisor:sim:descendant:') ||
        probe.startsWith('supervisor:field:observe-descendant:')

      if (descendant) {
        assert.ok(
          Number.isSafeInteger(event.descendant) && event.descendant > 0
        )
      }

      if (supervisor) {
        const [, , , status, nested] = probe.split(':')

        assert.equal(event.status, Number(status))
        assert.equal(event.children?.length, Number(nested))
        for (const child of event.children) {
          assert.ok(Number.isSafeInteger(child) && child > 0)
        }
      }

      assert.deepEqual(event, {
        type,
        probe,
        pid: event.pid,
        ...(descendant ? { descendant: event.descendant } : {}),
        ...(supervisor
          ? { children: event.children, executable: '/usr/bin/python3' }
          : {}),
        ...(probe === 'git' ? { action: event.action } : {}),
        status:
          supervisor || probe === 'git'
            ? event.status
            : Number(probe.startsWith('starter-reject-')),
        ...(probe === 'yarn-version' ? { version: '4.3.1' } : {})
      })
      if (probe === 'record-sync') {
        assert.equal(result.broker.pid, event.pid)
        probes.push({ runner: 'fixture-broker', pid: event.pid })
      } else {
        probes.push({ probe, pid: event.pid })
        if (descendant) {
          probes.push({ runner: 'fixture-child', pid: event.descendant })
        }

        if (supervisor) {
          for (const pid of event.children) {
            probes.push({ runner: 'fixture-child', pid })
          }
        }
      }
    } else if (type === 'deadline-worker') {
      assert.ok(
        expected?.[0].startsWith('deadline-') &&
          !deadlineThreads.has(event.threadId) &&
          Number.isSafeInteger(event.threadId) &&
          event.threadId > 0 &&
          op.inputs.includes(event.program)
      )
      assert.equal(
        event.program,
        'apps/asyra-design/test-data/ai-drawing/live-test-deadline.mjs'
      )
      deadlineThreads.add(event.threadId)
      threads.push(event)
    } else if (type === 'compiler') {
      assert.ok(op.aliases && !compiler)
      assert.deepEqual(event.aliases, op.aliases)
      compiler = true
    } else if (type === 'addon') {
      assert.ok(
        tools &&
          safePath(file) &&
          grants.addons.some((prefix) =>
            file.startsWith('node_modules/' + prefix)
          ) &&
          file.endsWith('.node') &&
          !addons.has(file),
        'Unverified native module'
      )
      addons.add(file)
    } else if (type === 'thread') {
      assert.ok(
        tools &&
          grants.worker &&
          event.tool === grants.worker &&
          event.program === op.thread.program &&
          threads.length < op.thread.count &&
          !threads.some((t) => t.threadId === event.threadId) &&
          Number.isSafeInteger(event.threadId) &&
          event.threadId > 0,
        'Unverified thread'
      )
      threads.push(event)
    } else if (type === 'virtual') {
      assert.ok(
        event.protocol === 'data' &&
          op.runtime.some(
            (item) => item.kind === 'import' && item.area === 'memory'
          )
      )
    } else if (type === 'test:enqueue') {
      assert.ok(
        !summary &&
          !started.has(testId) &&
          Number.isSafeInteger(testId) &&
          event.category === 'test' &&
          !event.skip &&
          !event.todo,
        'Invalid registration'
      )
      started.set(testId, event)
    } else if (type === 'test:pass') {
      assert.ok(!summary && !passed.has(testId), 'Duplicate result')
      assert.deepEqual(event, { ...started.get(testId), type })
      passed.add(testId)
    } else if (type === 'summary') {
      assert.ok(
        !summary && event.success,
        'Failed or repeated summary - ' + op.id
      )
      summary = event.counts
    } else {
      throw new Error(
        'Unexpected runner event - ' +
          type +
          ' - ' +
          (event.name ?? event.method ?? '')
      )
    }
  }

  assert.equal(
    probes.filter((p) => p.runner !== 'fixture-child').length,
    expected?.length ?? 0
  )
  if (expected) {
    evaluation?.finish()
    const { broker } = result

    assert.ok(Number.isSafeInteger(broker.pid) && broker.pid > 0)
    assert.ok(Number.isSafeInteger(pid) && pid > 0)
    if (streamed(expected)) {
      probes.push(...verifyProcesses(probes, broker))
    }

    const children = probes.filter((p) => p.runner !== 'fixture-broker')

    assert.equal(
      new Set([broker.pid, pid, ...children.map((p) => p.pid)]).size,
      children.length + 2
    )
    assert.deepEqual(broker.denied, [])
    assert.deepEqual(
      broker.commands,
      events
        .filter((e) => e.type === 'probe')
        .map((event) => {
          const command = { ...event }

          delete command.type

          return command
        })
    )
  } else {
    assert.equal(result.broker, undefined)
  }

  assert.equal(compiler, Boolean(op.aliases))
  assert.equal(
    threads.length,
    grants.worker
      ? op.thread.count
      : Number(Boolean(expected?.[0].startsWith('deadline-'))) * 6
  )
  if (grants.addons.length) {
    assert.ok(addons.size > 0, 'Missing native module observation')
  }

  verifyRegistrations(op.cases, started)
  assert.equal(passed.size, started.size)
  assert.ok(reads.has(op.args[1]), 'Test file never opened')
  assert.equal(summary?.tests, passed.size)
  assert.equal(summary.passed, passed.size)
  for (const field of ['skipped', 'todo', 'cancelled', 'failed']) {
    assert.equal(summary[field], 0)
  }

  return {
    cases: [...started.values()].map(({ file, name, line, column }) => ({
      file,
      name,
      line,
      column
    })),
    reads: [...reads].sort(),
    threads,
    addons: [...addons],
    launches: [
      { pid, runner: 'node', entry: op.args[1] },
      ...(expected
        ? [{ runner: 'fixture-broker', pid: result.broker.pid }]
        : []),
      ...probes.filter((p) => p.runner !== 'fixture-broker')
    ]
  }
}
