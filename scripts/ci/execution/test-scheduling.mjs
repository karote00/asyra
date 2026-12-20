import assert from 'node:assert/strict'
import { availableParallelism, totalmem } from 'node:os'

// A slot includes a harness, its test worker and the private source tree.
export function testConcurrency(
  cpus = availableParallelism(),
  bytes = Math.min(totalmem(), process.constrainedMemory() || Infinity)
) {
  return Math.max(1, Math.min(4, cpus, Math.floor(bytes / (3 * 1024 ** 3))))
}

function independent(command, pending) {
  const { runner, items } = command

  if (runner !== 'vitest' || items.length !== 1) {
    return false
  }

  const { operation } = items[0]

  return (
    !operation.fixture &&
    !operation.needs.some((id) => pending.has(id)) &&
    !operation.mounts?.some((id) => pending.has(id))
  )
}

// The planner supplies topological order. Never cross a dependency or
// a command that builds, supervises or brokers access to another process.
export async function runCommands(work, limit, run) {
  assert.ok(Number.isSafeInteger(limit) && limit > 0)
  const results = []

  for (let start = 0; start < work.length;) {
    const pending = new Set()
    let end = start

    while (limit > 1 && end < work.length && independent(work[end], pending)) {
      pending.add(work[end].items[0].operation.id)
      end++
    }

    if (end - start < 2) {
      results.push(await run(work[start++]))
      continue
    }

    // A failed task closes admission immediately. Wait for every borrowed
    // tree to be released before propagating the first failure to the group.
    let next = start
    let failure

    async function consume() {
      while (next < end && !failure) {
        const index = next++

        try {
          results[index] = await run(work[index])
        } catch (error) {
          failure ??= { error }
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(limit, end - start) }, consume)
    )
    if (failure) {
      throw failure.error
    }

    start = end
  }

  return results
}
