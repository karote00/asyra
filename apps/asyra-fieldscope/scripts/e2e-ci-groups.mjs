import fs from 'node:fs'
import path from 'node:path'

export const harvestShards = [1, 2]

export const CI_E2E_GROUPS = [
  {
    name: 'scene-configuration',
    files: [
      'e2e/configuration-immediate-edits.spec.ts',
      'e2e/configuration-clearance-history.spec.ts',
      'e2e/configuration-planted-scene-responsiveness.spec.ts',
      'e2e/configuration-canvas-history.spec.ts',
      'e2e/soil-history-shortcut.spec.ts'
    ]
  },
  {
    name: 'camera-interaction',
    files: ['e2e/camera-flight.spec.ts', 'e2e/camera-touch.spec.ts']
  },
  {
    name: 'greenhouse-model',
    files: ['e2e/crops.spec.ts', 'e2e/drains.spec.ts', 'e2e/greenhouse.spec.ts']
  },
  {
    name: 'locale-layout',
    files: [
      'e2e/locale-state.spec.ts',
      'e2e/locale-layout-360-zh-tw.spec.ts',
      'e2e/locale-layout-360-en.spec.ts',
      'e2e/locale-layout-390-zh-tw.spec.ts',
      'e2e/locale-layout-390-en.spec.ts',
      'e2e/locale-layout-768-zh-tw.spec.ts',
      'e2e/locale-layout-768-en.spec.ts',
      'e2e/locale-layout-1440-zh-tw.spec.ts',
      'e2e/locale-layout-1440-en.spec.ts'
    ]
  },
  {
    name: 'workspace-panels',
    files: [
      'e2e/panels.spec.ts',
      'e2e/panels-responsive.spec.ts',
      'e2e/reference-dialog.spec.ts'
    ]
  },
  {
    name: 'continuous-harvest',
    shards: harvestShards,
    files: ['e2e/continuous-harvest.spec.ts']
  },
  {
    name: 'robot-workspace',
    shards: ['robot'],
    files: [
      'e2e/arm-bench.spec.ts',
      'e2e/whole-robot.spec.ts',
      'e2e/harvester-recovery.spec.ts',
      'e2e/harvester-planted-harvest.spec.ts',
      'e2e/harvester-supported-bend.spec.ts',
      'e2e/harvester-leaf-release.spec.ts',
      'e2e/harvester-approach.spec.ts',
      'e2e/harvester-lane-history.spec.ts',
      'e2e/robot-layout-390-zh-tw.spec.ts',
      'e2e/robot-layout-390-en.spec.ts',
      'e2e/robot-layout-1440-zh-tw.spec.ts',
      'e2e/robot-layout-1440-en.spec.ts'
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

  return discovered
    .filter((file) => file.startsWith('e2e/') && file.endsWith('.spec.ts'))
    .sort()
}

export function mergePlaywrightReports(groupRuns) {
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
    const stats = report.stats ?? {}
    const passedCount = stats.expected ?? 0
    const skippedCount = stats.skipped ?? 0
    const failedCount = Math.max(
      stats.unexpected ?? 0,
      report.errors?.length ?? 0,
      run.exitCode === 0 ? 0 : 1
    )

    suites.push(...(report.suites ?? []))
    errors.push(...(report.errors ?? []))
    if (run.error) {
      errors.push({ message: `${run.group} runner error: ${run.error}` })
    }

    if (!report.stats || passedCount + skippedCount + failedCount === 0) {
      errors.push({ message: `${run.group} produced no test outcomes` })
    }

    totals.testCount += passedCount + failedCount
    totals.passedCount += passedCount
    totals.failedCount += failedCount
    totals.skippedCount += skippedCount
    totals.flakyCount += stats.flaky ?? 0
    totals.durationMs += stats.duration ?? 0
    groups.push({ group: run.group, exitCode: run.exitCode })
  }

  return {
    ...(groupRuns.find((run) => run.report)?.report?.config
      ? { config: groupRuns.find((run) => run.report).report.config }
      : {}),
    suites,
    errors,
    stats: {
      startTime:
        groupRuns.find((run) => run.report)?.report?.stats?.startTime ?? null,
      duration: totals.durationMs,
      expected: totals.passedCount,
      skipped: totals.skippedCount,
      unexpected: totals.failedCount,
      flaky: totals.flakyCount
    },
    ci: { totals, groups }
  }
}

export function selectBrowserGroups(inputs, shard) {
  if (shard) {
    const matches = CI_E2E_GROUPS.filter((group) =>
      group.shards?.some((id) => String(id) === shard)
    )

    if (inputs.length || matches.length !== 1) {
      throw new Error('Invalid isolated robot browser selection')
    }

    return matches
  }

  const files = inputs.map((file) =>
    file.replace(/^apps\/asyra-fieldscope\//, '')
  )

  if (!files.length) {
    return CI_E2E_GROUPS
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

export function harvestShardArgs(shard) {
  if (!harvestShards.includes(shard)) {
    throw new Error('Invalid continuous harvest shard')
  }

  // Distribute cases within a file. Each machine only renders one scene.
  return [
    '--fully-parallel',
    '--workers=1',
    `--shard=${shard}/${harvestShards.length}`
  ]
}

function checkHarvestReport(group, report, source, shard, seen) {
  const receipt = report?.ci
  const suites = report?.suites ?? []
  const stats = report?.stats

  if (
    !['sha', 'run', 'attempt'].every(
      (key) => source[key] && source[key] === receipt?.source?.[key]
    ) ||
    receipt.shard !== shard ||
    receipt.groups?.length !== 1 ||
    receipt.groups[0].group !== group.name ||
    receipt.groups[0].exitCode !== 0 ||
    report.errors?.length !== 0 ||
    suites.length !== group.files.length ||
    !group.files.every((file) =>
      suites.some(
        (suite) => 'e2e/' + suite.file === file && suite.specs?.length
      )
    ) ||
    stats?.skipped !== 0 ||
    stats?.unexpected !== 0 ||
    stats?.flaky !== 0
  ) {
    throw new Error('Invalid continuous harvest browser report')
  }

  if (
    !stats.expected ||
    stats.expected !== suites.reduce((n, s) => n + s.specs.length, 0)
  ) {
    throw new Error('Missing harvest browser outcomes')
  }

  for (const suite of suites) {
    for (const spec of suite.specs) {
      const [test] = spec.tests
      const key = JSON.stringify(['e2e/' + suite.file, spec.title])

      if (
        !spec.ok ||
        seen.has(key) ||
        spec.tests.length !== 1 ||
        test.status !== 'expected' ||
        test.results.length !== 1 ||
        test.results[0].status !== 'passed'
      ) {
        throw new Error(
          'Duplicate or unsuccessful harvest browser case: ' + spec.title
        )
      }

      seen.add(key)
    }
  }

  return { group: group.name, exitCode: 0, report }
}

// Only merge complete, non-overlapping evidence from this checkout and invocation.
export function verifiedHarvestRun(group, reports, source, inventory) {
  if (!group.shards || reports.length !== group.shards.length) {
    throw new Error('Incomplete harvest browser shards')
  }

  const seen = new Set()
  const runs = group.shards.map((shard, i) =>
    checkHarvestReport(group, reports[i], source, shard, seen)
  )
  const expected = new Set()

  for (const file of group.files) {
    const matches = inventory.suites.filter(
      (item) => 'e2e/' + item.file === file
    )

    if (
      matches.length !== 1 ||
      !matches[0].specs.length ||
      matches[0].suites?.length
    ) {
      throw new Error(
        'Missing or ambiguous harvest browser inventory - ' + file
      )
    }

    for (const spec of matches[0].specs) {
      const key = JSON.stringify([file, spec.title])

      if (expected.has(key) || !seen.has(key)) {
        throw new Error('Missing or duplicate harvest case - ' + key)
      }

      expected.add(key)
    }
  }

  if (
    inventory.errors?.length !== 0 ||
    !expected.size ||
    expected.size !== seen.size
  ) {
    throw new Error('Unexpected harvest browser inventory')
  }

  return {
    group: group.name,
    exitCode: 0,
    report: mergePlaywrightReports(runs)
  }
}
