import assert from 'node:assert/strict'
import path from 'node:path'
import { verifyRegistrations } from '../execution/registrations.mjs'

function verifySummary(data, count) {
  assert.equal(data.success, true)
  assert.equal(data.counts.tests, count)
  assert.equal(data.counts.passed, count)
  for (const id of ['failed', 'cancelled', 'skipped', 'todo', 'suites']) {
    assert.equal(data.counts[id], 0)
  }
}

// A file envelope, a declared test and the aggregate are different records.
// The process runner can reuse a numeric test ID in different files.
export async function checkResults(plan, events) {
  assert.ok(plan.size)
  const active = new Map()
  const envelopes = new Set()

  for (const [file, { cases }] of plan) {
    assert.ok(cases.length)
    active.set(path.resolve(file), {
      file,
      cases,
      started: new Map(),
      passed: new Set()
    })
  }

  const accepted = []
  let summary = false

  for await (const { type, data } of events) {
    assert.ok(!summary, 'Trailing evidence')
    if (type === 'test:fail') {
      throw data.details?.error ?? new Error('Failed proof - ' + data.name)
    }

    if (type === 'test:summary') {
      if (!data.entryFile) {
        assert.equal(active.size, 0, 'Incomplete file reports')
        verifySummary(data, accepted.length)
        summary = true
        continue
      }

      const row = active.get(data.entryFile)

      assert.ok(row && data.file === data.entryFile, 'Unexpected file summary')
      verifySummary(data, row.passed.size)
      assert.equal(row.started.size, row.passed.size)
      verifyRegistrations(row.cases, row.started)
      active.delete(data.entryFile)
      accepted.push(...row.started.values())
      continue
    }

    if (type !== 'test:enqueue' && type !== 'test:pass') {
      continue
    }

    if (type === 'test:enqueue' && !data.entryFile) {
      assert.ok(
        !envelopes.has(data.file) &&
          active.has(data.file) &&
          data.name === path.relative(process.cwd(), data.file)
      )
      envelopes.add(data.file)
      continue
    }

    const row = active.get(data.entryFile)

    assert.ok(row && data.file === data.entryFile, 'Unexpected proof owner')
    const { line, column, testId, name, nesting, skip, todo } = data

    assert.ok(
      Number.isSafeInteger(testId) && testId > 0 && !nesting && !skip && !todo
    )
    const observed = { file: row.file, line, column, testId, name }

    if (type === 'test:enqueue') {
      assert.ok(data.type === 'test' && !row.started.has(testId))
      row.started.set(testId, observed)
    } else {
      assert.ok(data.details?.type === 'test' && !row.passed.has(testId))
      assert.deepEqual(row.started.get(testId), observed)
      row.passed.add(testId)
    }
  }

  assert.ok(summary, 'Missing aggregate')

  return accepted
}
