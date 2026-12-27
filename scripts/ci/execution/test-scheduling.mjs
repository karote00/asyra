import assert from 'node:assert/strict'
import { availableParallelism, totalmem } from 'node:os'

const memoryBudget = () =>
  Math.min(totalmem(), process.constrainedMemory() || Infinity)

export function workerCapacity() {
  const cpus = availableParallelism()
  const memoryBytes = memoryBudget()

  return { cpus, memoryBytes, slots: testConcurrency(cpus, memoryBytes) }
}

// A slot includes a harness, its test worker and the private source tree.
export function testConcurrency(
  cpus = availableParallelism(),
  bytes = memoryBudget()
) {
  return Math.max(1, Math.min(4, cpus, Math.floor(bytes / (3 * 1024 ** 3))))
}

function parallel(command) {
  const { runner, items } = command

  if (items.length !== 1 || items[0].operation.fixture) {
    return false
  }

  return (
    runner === 'vitest' ||
    (runner === 'build' &&
      ['tsc', 'node', 'vite'].includes(items[0].operation.tool))
  )
}

// Use only statically known registrations to order a ready wave. Unknown
// domain sizes still require the full runtime registration check.
function registrations(operation) {
  let count = 0

  for (const site of operation.cases ?? []) {
    count += site.domains.reduce(
      (n, domain) => n * (domain.size ?? 1),
      site.size
    )
  }

  return count
}

// Keep test and build waves separate. A pending mount is a barrier even
// when it is an indirect prerequisite rather than an immediate dependency.
export async function runCommands(work, limit, run) {
  assert.ok(Number.isSafeInteger(limit) && limit > 0)
  const results = []

  for (let start = 0; start < work.length;) {
    if (limit === 1 || !parallel(work[start])) {
      results.push(await run(work[start++]))
      continue
    }

    const pending = new Set()
    const wave = []
    let end = start

    while (
      end < work.length &&
      work[end].runner === work[start].runner &&
      parallel(work[end])
    ) {
      const operation = work[end].items[0].operation
      const { id, needs, mounts = [] } = operation

      pending.add(id)
      wave.push({
        index: end++,
        id,
        dependencies: [...needs, ...mounts],
        count: registrations(operation)
      })
    }

    wave.sort((a, b) => b.count - a.count)
    const waiting = new Map(wave.map((item) => [item.index, item]))
    const active = new Set()
    let failure

    async function execute(index, id) {
      try {
        results[index] = await run(work[index])
        pending.delete(id)
      } catch (error) {
        failure ??= { error }
      }
    }

    while (waiting.size || active.size) {
      for (const [index, { id, dependencies }] of waiting) {
        if (failure || active.size === limit) {
          break
        }

        if (dependencies.some((dep) => pending.has(dep))) {
          continue
        }

        waiting.delete(index)
        const task = execute(index, id).finally(() => active.delete(task))

        active.add(task)
      }

      if (!active.size) {
        if (failure) {
          throw failure.error
        }

        assert.fail('Circular command dependencies')
      }

      await Promise.race(active)
      if (failure) {
        await Promise.all(active)
        throw failure.error
      }
    }

    start = end
  }

  return results
}
