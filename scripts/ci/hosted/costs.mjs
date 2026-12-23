import assert from 'node:assert/strict'

// A post-run reader. GitHub timestamps and hypothetical queue costs cannot
// authorize work, set test deadlines or enter a candidate digest.
export function scheduleSummary(jobs) {
  const windows = new Map()
  let runnerMs = 0

  for (const { name, started_at, completed_at } of jobs) {
    const start = Date.parse(started_at)
    const end = Date.parse(completed_at)

    assert.ok(end >= start && !windows.has(name))
    windows.set(name, { name, start, end })
    runnerMs += end - start
  }

  const plan = windows.get('plan')
  const collector = windows.get('validate')

  assert.ok(plan && collector)
  const workers = [...windows.values()].filter((w) =>
    /^worker \(g\d+\)$/.test(w.name)
  )
  const last = workers.reduce((a, b) => (a.end >= b.end ? a : b), plan)

  assert.ok(
    collector.start >= last.end && workers.every((w) => w.start >= plan.end)
  )

  return {
    elapsedMs: collector.end - plan.start,
    runnerMs,
    workerMs: workers.reduce((n, w) => n + w.end - w.start, 0),
    workerSpanMs: last.end - plan.end,
    collectorWaitMs: collector.start - last.end,
    startDelayMs: Object.fromEntries(
      workers.map((w) => [w.name, w.start - plan.end])
    ),
    last: last.name
  }
}

// A simultaneous burst with one shared runner pool. Give each request one
// dispatch per round before assigning its next job. Every job is indivisible.
export function queueModel(requests, jobs, capacity, setup) {
  assert.ok([requests, capacity].every((n) => Number.isSafeInteger(n) && n > 0))
  assert.ok(
    Number.isFinite(setup) &&
      setup >= 0 &&
      jobs.length &&
      jobs.every((n) => Number.isFinite(n) && n > 0)
  )
  const pool = Array(capacity).fill(0)
  const completion = Array(requests).fill(0)
  let maxWait = 0
  let work = 0

  for (const cost of jobs) {
    for (let i = 0; i < requests; i++) {
      const start = Math.min(...pool)
      const slot = pool.indexOf(start)

      if (!completion[i]) {
        maxWait = Math.max(maxWait, start)
      }

      pool[slot] = start + cost + setup
      completion[i] = Math.max(completion[i], pool[slot])
      work += cost
    }
  }

  completion.sort((a, b) => a - b)
  const last = completion.at(-1)

  return {
    work,
    last,
    finished: completion.filter(Boolean).length,
    maxWait,
    runnerTime: pool.reduce((a, b) => a + b, 0),
    p95: completion[Math.ceil(requests * 0.95) - 1],
    throughput: requests / last
  }
}
