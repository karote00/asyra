import assert from 'node:assert/strict'
import test from 'node:test'
import { CI_E2E_GROUPS, mergePlaywrightReports } from '../e2e-ci-groups.mjs'

test('merged CI report retains every group suite, failure and timing result', () => {
  const merged = mergePlaywrightReports([
    {
      group: 'first',
      exitCode: 0,
      report: {
        suites: [{ title: 'first.spec.ts', specs: [] }],
        errors: [],
        stats: {
          expected: 2,
          skipped: 1,
          unexpected: 0,
          flaky: 0,
          duration: 8000
        }
      }
    },
    {
      group: 'second',
      exitCode: 1,
      report: {
        suites: [{ title: 'second.spec.ts', specs: [] }],
        errors: [{ message: 'assertion failed' }],
        stats: {
          expected: 0,
          skipped: 0,
          unexpected: 1,
          flaky: 0,
          duration: 10000
        }
      }
    }
  ])

  assert.equal(merged.suites.length, 2)
  assert.equal(merged.errors.length, 1)
  assert.deepEqual(merged.stats, {
    startTime: null,
    duration: 18000,
    expected: 2,
    skipped: 1,
    unexpected: 1,
    flaky: 0
  })
  assert.deepEqual(merged.ci.groups, [
    { group: 'first', exitCode: 0 },
    { group: 'second', exitCode: 1 }
  ])
})

test('selected browser specs stay in their owned group and reject missing paths', async () => {
  const { selectBrowserGroups } = await import('../e2e-ci-groups.mjs')

  assert.throws(() => selectBrowserGroups([]), /Empty/)
  const allFiles = CI_E2E_GROUPS.flatMap((group) => group.files)

  assert.deepEqual(selectBrowserGroups(allFiles), CI_E2E_GROUPS)
  const selected = selectBrowserGroups(['e2e/camera-flight.spec.ts'])

  assert.deepEqual(selected, [
    { name: 'camera-interaction', files: ['e2e/camera-flight.spec.ts'] }
  ])
  assert.throws(() => selectBrowserGroups(['e2e/missing.spec.ts']), /Unknown/)
  assert.throws(
    () =>
      selectBrowserGroups([
        'e2e/camera-flight.spec.ts',
        'e2e/camera-flight.spec.ts'
      ]),
    /Duplicate/
  )
})
