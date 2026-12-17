import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import {
  CI_E2E_GROUPS,
  collectBrowserSpecFiles,
  mergePlaywrightReports
} from '../e2e-ci-groups.mjs'

const appRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

test('project reopen checks have independent browser processes', () => {
  for (const name of [
    'automatic-persistence',
    'history-editing',
    'workbench-flow'
  ]) {
    const file = 'e2e/__tests__/' + name + '.spec.ts'

    assert.deepEqual(
      CI_E2E_GROUPS.find((group) => group.files.includes(file))?.files,
      [file]
    )
  }

  assert.equal(
    new Set(CI_E2E_GROUPS.map((group) => group.name)).size,
    CI_E2E_GROUPS.length
  )
})

test('bounded CI groups cover each configured Sim browser spec exactly once', () => {
  const selected = CI_E2E_GROUPS.flatMap((group) => group.files)

  assert.ok(CI_E2E_GROUPS.length > 1)
  assert.ok(CI_E2E_GROUPS.every((group) => group.files.length > 0))
  assert.equal(new Set(selected).size, selected.length)
  assert.deepEqual(selected.toSorted(), collectBrowserSpecFiles(appRoot))
  assert.ok(
    selected.every((file) => fs.statSync(path.join(appRoot, file)).isFile())
  )
  const resourceGroups = CI_E2E_GROUPS.filter((group) =>
    group.name.startsWith('representative-resource-candidate-')
  )

  assert.equal(resourceGroups.length, 3)
  assert.ok(resourceGroups.every((group) => group.files.length === 1))
  assert.deepEqual(
    resourceGroups.map((group) => group.files[0]),
    [1, 2, 3].map(
      (candidate) =>
        `src/analysis/methods/__tests__/representative-resource-candidate-${candidate}.browser.spec.ts`
    )
  )
  const cancellationGroup = CI_E2E_GROUPS.find(
    (group) => group.name === 'analysis-cancellation'
  )

  assert.deepEqual(cancellationGroup?.files, [
    'e2e/__tests__/analysis-cancellation.spec.ts'
  ])
})

test('merged reports preserve every outcome and bind each run command to identity', () => {
  const merged = mergePlaywrightReports(
    [
      {
        group: 'first',
        command: ['yarn', 'playwright', 'test', 'one.spec.ts'],
        exitCode: 0,
        startedAt: '2026-09-28T00:00:00.000Z',
        finishedAt: '2026-09-28T00:00:08.000Z',
        outputDirectory: 'test-results/ci/first',
        reportPath: '.ci-workspace-results/first.playwright.json',
        report: {
          suites: [
            {
              title: 'one.spec.ts',
              specs: [{ tests: [{ results: [{ status: 'passed' }] }] }]
            }
          ],
          errors: [],
          stats: {
            expected: 1,
            skipped: 0,
            unexpected: 0,
            flaky: 0,
            duration: 8000
          }
        }
      },
      {
        group: 'second',
        command: ['yarn', 'playwright', 'test', 'two.spec.ts'],
        exitCode: 1,
        startedAt: '2026-09-28T00:00:08.000Z',
        finishedAt: '2026-09-28T00:00:18.000Z',
        outputDirectory: 'test-results/ci/second',
        reportPath: '.ci-workspace-results/second.playwright.json',
        report: {
          suites: [
            {
              title: 'two.spec.ts',
              specs: [{ tests: [{ results: [{ status: 'failed' }] }] }]
            }
          ],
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
    ],
    {
      repository: 'example-org/example-repository',
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      run: 'local-run-1',
      attempt: '3'
    }
  )

  assert.equal(merged.suites.length, 2)
  assert.equal(merged.errors.length, 1)
  assert.deepEqual(merged.ci.identity, {
    repository: 'example-org/example-repository',
    base: 'a'.repeat(40),
    head: 'b'.repeat(40),
    run: 'local-run-1',
    attempt: '3'
  })
  assert.equal(merged.ci.totals.testCount, 2)
  assert.equal(merged.ci.totals.passedCount, 1)
  assert.equal(merged.ci.totals.failedCount, 2)
  assert.equal(merged.ci.totals.skippedCount, 0)
  assert.equal(merged.ci.groups[1].exitCode, 1)
  assert.equal(merged.ci.groups[1].command.at(-1), 'two.spec.ts')
  assert.equal(merged.ci.groups[1].outputDirectory, 'test-results/ci/second')
})

test('exact browser selection preserves process groups and rejects invalid inputs', async () => {
  const { selectBrowserGroups } = await import('../e2e-ci-groups.mjs')

  assert.throws(() => selectBrowserGroups([]), /Empty/)
  const allFiles = CI_E2E_GROUPS.flatMap((group) => group.files)

  assert.deepEqual(selectBrowserGroups(allFiles), CI_E2E_GROUPS)

  assert.equal(typeof selectBrowserGroups, 'function')
  const file = 'e2e/__tests__/viewport-navigation.spec.ts'

  assert.deepEqual(selectBrowserGroups([`apps/asyra-sim/${file}`]), [
    { name: 'browser-navigation', files: [file] }
  ])
  assert.throws(() => selectBrowserGroups([file, file]), /Duplicate/)
  assert.throws(() => selectBrowserGroups(['unknown.spec.ts']), /Unknown/)
  const source = fs.readFileSync(
    path.join(appRoot, 'scripts/run-e2e-ci.mjs'),
    'utf8'
  )

  assert.match(source, /selectBrowserGroups\(process\.argv\.slice\(2\)\)/)
})

test('incomplete-group accounting uses only the selected browser inventory', () => {
  const source = fs.readFileSync(
    path.join(appRoot, 'scripts/run-e2e-ci.mjs'),
    'utf8'
  )

  assert.match(source, /groupRuns\.length < selectedGroups\.length/)
  assert.match(source, /selectedGroups\.slice\(groupRuns\.length\)/)
})

test('the wafer process browser suite has its own supervised time budget', () => {
  const file = 'e2e/__tests__/wafer-process.spec.ts'
  const group = CI_E2E_GROUPS.find(({ files }) => files.includes(file))

  assert.deepEqual(group?.files, [file])
})
