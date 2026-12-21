import { launchChild } from '../../ci/execution/vitest-process.mjs'
import { setImmediate } from 'node:timers/promises'
import {
  runCommands,
  testConcurrency
} from '../../ci/execution/test-scheduling.mjs'

import assert from 'node:assert/strict'
import test from 'node:test'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { example, operation } from './plan-examples.mjs'
import { packPlan, unpackPlan } from '../../ci/planning/dispatch.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
test('the matrix carries only bounded IDs for large plans and never truncates a contract', () => {
  const rows = Array.from({ length: 541 }, (_, n) =>
    operation('test-' + n, ['app.ts'], { context: 'z'.repeat(2200) })
  )
  const plan = planCandidate(
    example(
      { 'app.ts': 'new' },
      {
        compile: (s) =>
          operationGraph({ files: [...s.entries.keys()], declarations: rows })
      }
    )
  )
  const { output, content } = packPlan(plan)

  assert.deepEqual(output.groups, ['g0'])
  assert.ok(content.length > 1024 * 1024)
  assert.ok(JSON.stringify(output).length < 4096)
  assert.deepEqual(
    plan.groups.flatMap((g) => g.operations).sort(),
    rows.map((row) => row.id).sort()
  )
  assert.deepEqual(unpackPlan(content, output), plan)
  assert.throws(() => unpackPlan(content.replace('test-1', 'test-X'), output))
  assert.throws(() => unpackPlan(content, { ...output, groups: [] }))
  assert.throws(() => plan.groups[0].operations.push('hidden'))
})
test('zero work produces zero groups and the same artifact verification rules', () => {
  const empty = planCandidate(example())
  const { output, content } = packPlan(empty)

  assert.deepEqual(unpackPlan(content, output).groups, [])
  assert.throws(() => unpackPlan(content, { ...output, artifact: 'another' }))
})

test('one small tooling edit co-locates its independent file checks and Node contract without expanding the file list', () => {
  const rows = ['eslint', 'dependency', 'naming', 'node'].map((r) =>
    operation(r, ['app.ts'], {
      runner: r,
      args: r === 'node' ? ['--test', 'app.ts'] : ['app.ts'],
      tools: ['eslint', 'dependency'].includes(r) ? [r] : []
    })
  )
  const plan = planCandidate(
    example(
      { 'app.ts': 'new' },
      {
        compile: (s) =>
          operationGraph({ files: [...s.entries.keys()], declarations: rows })
      }
    )
  )

  assert.deepEqual(plan.groups, [{ id: 'g0', operations: plan.execute }])
})

test('independent build roots overlap without crossing mounts, a serial builder or the test boundary', async () => {
  const tasks = [
    command('root', 'build', { tool: 'tsc' }),
    command('consumer', 'build', { tool: 'vite', mounts: ['root'] }),
    command('unrelated', 'build', { tool: 'node' }),
    command('serial', 'build', { tool: 'next' }),
    command('last', 'build', { tool: 'tsc' }),
    command('check')
  ]
  const release = Promise.withResolvers()
  const started = []
  const running = runCommands(tasks, 2, async (task) => {
    started.push(task)
    if (task === tasks[0]) {
      await release.promise
    }

    return task
  })

  await setImmediate()
  const beforeRelease = [...started]

  release.resolve()
  assert.deepEqual(await running, tasks)
  assert.deepEqual(beforeRelease, [tasks[0], tasks[2]])
  assert.deepEqual(started.slice(2), [tasks[1], ...tasks.slice(3)])
})

function command(id, runner = 'vitest', extras = {}) {
  return { runner, items: [{ operation: { id, needs: [], ...extras } }] }
}

test('isolated files fill the available slots and keep plan order across barriers', async () => {
  const commands = [
    command('slow'),
    command('fast'),
    command('another'),
    command('build', 'build'),
    command('after', 'vitest', { needs: ['build'] }),
    command('supervisor', 'supervised'),
    command('fixture', 'vitest', { fixture: 'server' })
  ]
  const active = new Set()
  const started = []
  const first = Promise.withResolvers()
  const results = await runCommands(commands, 2, async (command) => {
    const { id } = command.items[0].operation

    started.push(id)
    if (started.length > 3) {
      assert.equal(active.size, 0)
    }

    active.add(id)
    assert.ok(active.size <= 2)
    if (id === 'slow') {
      await first.promise
    }

    if (id === 'another') {
      assert.deepEqual([...active], ['slow', 'another'])
      first.resolve()
    }

    active.delete(id)

    return id
  })

  assert.deepEqual(
    results,
    commands.map((c) => c.items[0].operation.id)
  )
  assert.deepEqual(started, results)
  assert.equal(active.size, 0)
})

test('failed files stop admission and wait for already started work to clean up', async () => {
  const started = [],
    finished = []
  const release = Promise.withResolvers()
  const failed = runCommands(
    [
      command('fail'),
      command('drain'),
      command('skip'),
      command('build', 'build')
    ],
    2,
    async (command) => {
      const { id } = command.items[0].operation

      started.push(id)
      try {
        if (id === 'fail') {
          throw new Error('rejected file')
        }

        if (id === 'drain') {
          await release.promise
        }
      } finally {
        finished.push(id)
      }
    }
  )

  await setImmediate()
  assert.deepEqual(started, ['fail', 'drain'])
  release.resolve()
  await assert.rejects(failed, /rejected file/)
  assert.deepEqual(finished, started)
})

test('dependency, CPU and memory limits prevent unsafe test overlap', async () => {
  assert.equal(testConcurrency(1, 16 * 1024 ** 3), 1)
  assert.equal(testConcurrency(8, 4 * 1024 ** 3), 1)
  assert.equal(testConcurrency(16, 64 * 1024 ** 3), 4)
  assert.equal(testConcurrency(4, 7 * 1024 ** 3), 2)
  for (const limit of [1, 2]) {
    let previous = false
    const commands = [
      command('one'),
      command('two', 'vitest', { needs: ['one'] })
    ]
    const result = await runCommands(commands, limit, async (c) => {
      if (c === commands[0]) {
        await setImmediate()
        previous = true
      } else {
        assert.ok(previous)
      }

      return c
    })

    assert.deepEqual(result, commands)
  }
})

test('Vitest process delivery drains separate evidence pipes and rejects excess output', async () => {
  const run = (program, maxBuffer) =>
    launchChild(process.execPath, ['-e', program], {
      input: 'request',
      maxBuffer,
      stdio: Array(5).fill('pipe')
    })

  const result = await run(
    `
 const fs=require('node:fs')
 fs.writeFileSync(3,fs.readFileSync(0))
 fs.writeFileSync(4,'fixture')
 process.stdout.write('ready')
 process.stderr.write('diagnostic')
 process.exitCode = 3
 `,
    128
  )

  assert.equal(result.status, 3)
  assert.equal(result.signal, null)
  assert.deepEqual(result.output.slice(1), [
    'ready',
    'diagnostic',
    'request',
    'fixture'
  ])
  await assert.rejects(
    () => run("process.stdout.write('oversize')", 4),
    /exceeded its buffer/
  )
})

test('larger registrations start early inside a parallel wave without crossing mounts or barriers', async () => {
  const suite = (id, size, needs = []) =>
    command(id, 'vitest', { needs, cases: [{ size, domains: [] }] })

  const tasks = [
    suite('first', 1),
    suite('second', 2),
    suite('long', 100),
    suite('after', 200, ['first']),
    command('barrier', 'supervised'),
    suite('tail', 400)
  ]
  const order = []
  const result = await runCommands(tasks, 2, async (task) => {
    order.push(task.items[0].operation.id)

    return task
  })

  assert.deepEqual(result, tasks)
  assert.deepEqual(order, [
    'long',
    'second',
    'first',
    'after',
    'barrier',
    'tail'
  ])
})
