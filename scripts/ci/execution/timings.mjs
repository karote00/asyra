import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { resourceWindow, validResources } from './worker-resources.mjs'
import { testConcurrency } from './test-scheduling.mjs'

export const clock = () => Math.floor(performance.now())

export function observeWork() {
  const start = clock()
  const resources = resourceWindow()
  const commands = []
  const tools = []
  const products = []

  return {
    begin(tasks, capacity) {
      const lookup = new Map(tasks.map((task, i) => [task, i]))
      const ready = clock()

      return {
        async run(task, execute) {
          const usage = resourceWindow()
          const phases = {}
          const at = clock()
          const reports = await execute(task, phases)

          commands[lookup.get(task)] = {
            ids: task.items.map((row) => row.operation.id),
            runner: task.runner,
            startMs: at - start,
            ms: clock() - at,
            phases,
            resources: usage()
          }

          return reports
        },

        finish() {
          return {
            ...capacity,
            resources: resources(),
            elapsedMs: clock() - start,
            preparationMs: ready - start,
            commands,
            tools,
            products
          }
        }
      }
    },

    tool(at, { key, action }, phases) {
      tools.push({ key, action, ms: clock() - at, phases })
    },

    product(at, id, action) {
      products.push({ id, action, ms: clock() - at })
    }
  }
}

export function verifyTimings({ timing, launches, effects, restored }) {
  const { commands, tools, products, elapsedMs, preparationMs } = timing

  assert.deepEqual(
    commands.map(({ runner, ids }) => ({ runner, ids })),
    launches.map(({ runner, ids }) => ({ runner, ids }))
  )
  assert.deepEqual(
    tools.map(({ key, action }) => ({ key, action })),
    effects.map(({ key, action }) => ({ key, action }))
  )
  assert.deepEqual(
    products.filter((row) => row.action === 'restore').map((row) => row.id),
    restored.map((row) => row.id)
  )
  assert.equal(new Set(products.map((row) => row.id)).size, products.length)
  const builds = new Set(
    launches.filter((row) => row.runner === 'build').flatMap((row) => row.ids)
  )

  for (const { action, id } of products) {
    assert.ok(action === 'restore' || (action === 'miss' && builds.has(id)))
  }

  for (const value of [
    elapsedMs,
    preparationMs,
    ...[...commands, ...tools, ...products].map((row) => row.ms)
  ]) {
    assert.ok(
      Number.isSafeInteger(value) && value >= 0 && value <= elapsedMs,
      'Invalid elapsed time'
    )
  }

  assert.ok(
    [...tools, ...products].reduce((n, row) => n + row.ms, 0) <= preparationMs
  )
  const { cpus, memoryBytes, slots } = timing

  assert.ok([cpus, memoryBytes].every((n) => Number.isSafeInteger(n) && n > 0))
  assert.equal(slots, testConcurrency(cpus, memoryBytes))
  assert.ok(validResources(timing.resources))
  for (const { startMs, ms, resources } of commands) {
    assert.ok(validResources(resources))
    assert.ok(Number.isSafeInteger(startMs) && startMs >= preparationMs)
    assert.ok(startMs + ms <= elapsedMs)
  }

  for (const { phases } of [...tools, ...commands]) {
    assert.ok(
      Object.values(phases).every(
        (v) => v === null || (Number.isFinite(v) && v >= 0)
      )
    )
  }
}
