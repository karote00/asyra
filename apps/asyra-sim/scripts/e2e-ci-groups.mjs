import fs from 'node:fs'
import path from 'node:path'

export const CI_E2E_GROUPS = [
  // A reload reopens durable storage and reinitializes the viewport. Give
  // these journeys independent process guards, keeping a single worker.
  ...['automatic-persistence', 'history-editing', 'workbench-flow'].map(
    (name) => ({ name, files: ['e2e/__tests__/' + name + '.spec.ts'] })
  ),
  {
    name: 'project-state',
    files: [
      'e2e/__tests__/projects.spec.ts',
      'e2e/__tests__/pilot-recovery.spec.ts'
    ]
  },
  {
    name: 'project-comparison',
    files: [
      'e2e/__tests__/visual-references.spec.ts',
      'e2e/__tests__/candidate-comparison.spec.ts'
    ]
  },
  {
    name: 'project-evidence',
    files: [
      'e2e/__tests__/retained-runs.spec.ts',
      'e2e/__tests__/field-observations.spec.ts'
    ]
  },
  {
    name: 'history-and-fields',
    files: [
      'e2e/__tests__/history-shortcuts.spec.ts',
      'e2e/__tests__/object-fields.spec.ts'
    ]
  },
  {
    name: 'analysis-inputs',
    files: [
      'e2e/__tests__/acceptance-rules.spec.ts',
      'e2e/__tests__/resources.spec.ts',
      'e2e/__tests__/workcell.spec.ts',
      'e2e/__tests__/original-part-admission.spec.ts'
    ]
  },
  {
    name: 'analysis-cancellation',
    files: ['e2e/__tests__/analysis-cancellation.spec.ts']
  },
  {
    name: 'analysis-runs',
    files: [
      'e2e/__tests__/methods.spec.ts',
      'e2e/__tests__/experiments.spec.ts',
      'e2e/__tests__/formal-outcomes.spec.ts'
    ]
  },
  {
    name: 'representative-resource-candidate-1',
    files: [
      'src/analysis/methods/__tests__/representative-resource-candidate-1.browser.spec.ts'
    ]
  },
  {
    name: 'representative-resource-candidate-2',
    files: [
      'src/analysis/methods/__tests__/representative-resource-candidate-2.browser.spec.ts'
    ]
  },
  {
    name: 'representative-resource-candidate-3',
    files: [
      'src/analysis/methods/__tests__/representative-resource-candidate-3.browser.spec.ts'
    ]
  },
  {
    name: 'playback-feedback',
    files: [
      'e2e/__tests__/live-playback.spec.ts',
      'e2e/__tests__/manual-seek.spec.ts',
      'e2e/__tests__/mixed-pair-feedback.spec.ts',
      'e2e/__tests__/timeline-target-pose.spec.ts'
    ]
  },
  {
    name: 'playback-continuity',
    files: [
      'e2e/__tests__/playback-continuity.spec.ts',
      'e2e/__tests__/playback-latency.spec.ts',
      'e2e/__tests__/playback-notice.spec.ts'
    ]
  },
  {
    name: 'browser-navigation',
    files: [
      'e2e/__tests__/navigation-performance.spec.ts',
      'e2e/__tests__/trackpad-navigation.spec.ts',
      'e2e/__tests__/viewport-navigation.spec.ts'
    ]
  },
  {
    name: 'browser-analysis-runtime',
    files: [
      'src/analysis/__tests__/runner.browser.spec.ts',
      'src/analysis/__tests__/etching-feasibility.browser.spec.ts',
      'src/analysis/__tests__/budget-baseline.browser.spec.ts',
      'src/analysis/methods/__tests__/runtime.browser.spec.ts'
    ]
  },
  {
    name: 'browser-platform-runtime',
    files: [
      'src/domain/__tests__/runtime.browser.spec.ts',
      'src/engine/glb/__tests__/runtime.browser.spec.ts',
      'src/storage/__tests__/runtime.browser.spec.ts'
    ]
  },
  {
    name: 'workbench-import',
    files: [
      'e2e/__tests__/trajectory-import.spec.ts',
      'e2e/__tests__/etching-workbench.spec.ts'
    ]
  },
  {
    name: 'pattern-studio',
    files: [
      'e2e/__tests__/pattern-studio.spec.ts',
      'e2e/__tests__/wafer-stack.spec.ts',
      'e2e/__tests__/process-editor.spec.ts',
      'e2e/__tests__/pattern-calibration.spec.ts'
    ]
  },
  {
    name: 'lithography-process',
    files: [
      'e2e/__tests__/optical-placement.spec.ts',
      'e2e/__tests__/lithography-workbench.spec.ts',
      'e2e/__tests__/process-transfer.spec.ts',
      'src/analysis/__tests__/lithography-feasibility.browser.spec.ts',
      'src/analysis/__tests__/pattern-worker.browser.spec.ts'
    ]
  },
  {
    name: 'wafer-process',
    files: ['e2e/__tests__/wafer-process.spec.ts']
  },
  {
    name: 'workbench-controls',
    files: [
      'e2e/__tests__/toolbar.spec.ts',
      'e2e/__tests__/starter-experiments.spec.ts'
    ]
  },
  {
    name: 'visual-workbench',
    files: [
      'e2e/__tests__/theme.spec.ts',
      'e2e/__tests__/workbench-review.spec.ts',
      'e2e/__tests__/mechanical-review.spec.ts'
    ]
  }
]

function walkFiles(directory, root, output) {
  if (!fs.existsSync(directory)) {
    return
  }

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name)

    if (entry.isDirectory()) {
      walkFiles(absolute, root, output)
    } else if (entry.isFile()) {
      output.push(path.relative(root, absolute).split(path.sep).join('/'))
    }
  }
}

export function collectBrowserSpecFiles(workspaceRoot) {
  const discovered = []

  walkFiles(path.join(workspaceRoot, 'e2e'), workspaceRoot, discovered)
  walkFiles(path.join(workspaceRoot, 'src'), workspaceRoot, discovered)

  return discovered
    .filter(
      (file) =>
        (file.startsWith('e2e/') && file.endsWith('.spec.ts')) ||
        (file.startsWith('src/') &&
          path.basename(path.dirname(file)) === '__tests__' &&
          file.endsWith('.browser.spec.ts'))
    )
    .sort()
}

function reportCounts(report) {
  let passedCount = 0
  let failedTestCount = 0

  const visit = (suites) => {
    for (const suite of suites ?? []) {
      for (const spec of suite.specs ?? []) {
        for (const test of spec.tests ?? []) {
          for (const result of test.results ?? []) {
            if (result.status === 'passed') {
              passedCount++
            } else if (['failed', 'timedOut'].includes(result.status)) {
              failedTestCount++
            }
          }
        }
      }

      visit(suite.suites)
    }
  }

  visit(report?.suites)
  const errorCount = report?.errors?.length ?? 0

  return {
    testCount: passedCount + failedTestCount,
    passedCount,
    failedTestCount,
    errorCount,
    failedCount: failedTestCount + errorCount
  }
}

export function mergePlaywrightReports(groupRuns, identity) {
  const suites = []
  const errors = []
  const groups = []
  const totals = {
    testCount: 0,
    passedCount: 0,
    failedCount: 0,
    skippedCount: 0,
    flakyCount: 0,
    durationMs: 0
  }

  for (const run of groupRuns) {
    const report = run.report ?? { suites: [], errors: [] }
    const counts = reportCounts(report)

    suites.push(...(report.suites ?? []))
    errors.push(...(report.errors ?? []))
    if (run.error) {
      errors.push({ message: `${run.group} runner error: ${run.error}` })
    }

    if (
      run.exitCode !== 0 &&
      !report.errors?.length &&
      counts.failedCount === 0
    ) {
      errors.push({
        message: `${run.group} exited with status ${run.exitCode}`
      })
    }

    const failedCount = Math.max(counts.failedCount, run.exitCode === 0 ? 0 : 1)
    const stats = report.stats ?? {}

    totals.testCount += counts.testCount
    totals.passedCount += counts.passedCount
    totals.failedCount += failedCount
    totals.skippedCount += stats.skipped ?? 0
    totals.flakyCount += stats.flaky ?? 0
    totals.durationMs += stats.duration ?? 0
    groups.push({
      group: run.group,
      command: run.command,
      exitCode: run.exitCode,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      outputDirectory: run.outputDirectory,
      reportPath: run.reportPath,
      outcomeCounts: {
        testCount: counts.testCount,
        ...counts,
        skippedCount: stats.skipped ?? 0,
        flakyCount: stats.flaky ?? 0
      },
      error: run.error ?? null
    })
  }

  return {
    suites,
    errors,
    stats: {
      startTime: groupRuns[0]?.startedAt ?? null,
      duration: totals.durationMs,
      expected: totals.passedCount,
      skipped: totals.skippedCount,
      unexpected: totals.failedCount,
      flaky: totals.flakyCount
    },
    ci: { identity, totals, groups }
  }
}

export function selectBrowserGroups(inputs) {
  const files = inputs.map((file) => file.replace(/^apps\/asyra-sim\//, ''))

  if (!files.length) {
    throw new Error('Empty browser selection')
  }

  if (new Set(files).size !== files.length) {
    throw new Error('Duplicate browser selection')
  }

  const known = new Set(CI_E2E_GROUPS.flatMap((group) => group.files))

  if (files.some((file) => !known.has(file))) {
    throw new Error('Unknown browser selection')
  }

  return CI_E2E_GROUPS.map((group) => ({
    ...group,
    files: group.files.filter((file) => files.includes(file))
  })).filter((group) => group.files.length)
}
