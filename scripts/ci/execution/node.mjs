import { isolatedTree } from './materialize.mjs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import assert from 'node:assert/strict'
import { safePath } from '../planning/paths.mjs'
import { dedicatedSource } from '../operations/boundary.mjs'

const harness = fileURLToPath(new URL('./node-child.mjs', import.meta.url))

export function runNode(entry, inputs) {
  return launch(entry, inputs)
}

export function isolatedNode(op, source, parent) {
  assert.equal(op.runner, 'node')
  assert.deepEqual(op.args, ['--test', op.args[1]])
  assert.equal(op.tools.length, 0)

  return isolatedTree({ op, source, parent }, (area) =>
    launch(op.args[1], op.inputs, area)
  )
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

  const launched = spawnSync(
    process.execPath,
    ['--permission', '--allow-fs-read=' + harness, ...grants, harness, entry],
    {
      cwd,
      env: { TZ: 'UTC', LANG: 'C', CI: 'true', ...area?.env },
      stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024
    }
  )

  if (launched.error) {
    throw launched.error
  }

  const records = launched.output[3].trimEnd()

  return {
    pid: launched.pid,
    code: launched.status,
    signal: launched.signal,
    stderr: launched.stderr,
    stdout: launched.stdout,
    events: records ? records.split('\n').map((line) => JSON.parse(line)) : []
  }
}

function verifyRegistrations(sites, started) {
  assert.ok(sites.length, 'No required cases')
  const remaining = new Map(started)

  for (const site of sites) {
    const matches = [...remaining.values()].filter(
      (item) =>
        item.file === site.file &&
        item.line === site.line &&
        item.column === site.column
    )

    assert.equal(
      matches.length,
      site.count,
      'Registration - ' + site.file + ' line ' + site.line
    )
    assert.equal(
      new Set(matches.map((item) => item.name)).size,
      matches.length,
      'Duplicate title'
    )
    for (const match of matches) {
      assert.ok(typeof match.name === 'string' && match.name.trim())
      if (site.title) {
        assert.equal(match.name, site.title)
      }

      remaining.delete(match.testId)
    }

    for (const name of site.members ?? []) {
      assert.equal(
        matches.filter((item) => item.name.includes(name)).length,
        1,
        'Missing member - ' + name
      )
    }
  }

  assert.equal(remaining.size, 0, 'Unexpected case')
}

export function verifyNode(op, result) {
  const { events, pid, code, signal } = result

  assert.equal(op.runner, 'node')
  assert.equal(code, 0, result.stderr?.slice(-800))
  assert.equal(signal, null)
  assert.deepEqual(events[0], {
    type: 'start',
    pid,
    entry: op.args[1],
    restriction: 'node-permission'
  })
  assert.deepEqual(events.at(-1), { type: 'end', pid })
  const reads = new Set()
  const started = new Map()
  const passed = new Set()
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

      assert.ok(['read', 'listing', 'probe', 'module'].includes(kind))
      const observed =
        kind === 'probe' &&
        (op.presence?.includes(file) || op.absent?.includes(file))
      const directory =
        ['probe', 'listing'].includes(kind) &&
        [...op.inputs, ...(op.presence ?? [])].some((item) =>
          item.startsWith(file + '/')
        )

      assert.ok(
        observed || directory || op.inputs.includes(file),
        'Unexpected ' + kind + ' - ' + file
      )
      if (op.inputs.includes(file)) {
        reads.add(file)
      }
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
    launches: [{ pid, runner: 'node', entry: op.args[1] }]
  }
}
