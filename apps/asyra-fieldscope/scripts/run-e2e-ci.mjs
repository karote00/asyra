import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { createRequire } from 'node:module'

import {
  CI_E2E_GROUPS,
  selectBrowserGroups,
  collectBrowserSpecFiles,
  mergePlaywrightReports,
  harvestShardArgs,
  verifiedHarvestRun
} from './e2e-ci-groups.mjs'

const require = createRequire(import.meta.url)
const appRoot = fileURLToPath(new URL('../', import.meta.url))
const reportPath = path.resolve(
  process.env.PLAYWRIGHT_JSON_OUTPUT_FILE ??
    path.join(appRoot, '.artifacts', 'fieldscope-e2e-ci.playwright.json')
)
const assigned = CI_E2E_GROUPS.flatMap(({ files }) => files).toSorted()

if (
  assigned.length !== new Set(assigned).size ||
  JSON.stringify(assigned) !== JSON.stringify(collectBrowserSpecFiles(appRoot))
) {
  throw new Error(
    'Asyra FieldScope CI groups must cover every browser spec once'
  )
}

const artifactDirectory = path.join(appRoot, '.artifacts', 'e2e-ci')
// Chrome's Linux singleton socket must fit sun_path independently of report paths.
const temporaryDirectory = path.resolve(appRoot, '../../tmp/browser')
const outputRoot = path.join(appRoot, 'test-results', 'ci', `${Date.now()}`)
const totalTimeoutMs = 900_000
const startedAt = Date.now()

fs.mkdirSync(path.dirname(reportPath), { recursive: true })
fs.mkdirSync(artifactDirectory, { recursive: true })
fs.mkdirSync(temporaryDirectory, { recursive: true })

let activeChild
let receivedSignal = null

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    receivedSignal = signal
    activeChild?.kill(signal)
  })
}

function runPlaywright(command, environment) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, command, {
      cwd: appRoot,
      env: environment,
      stdio: 'inherit'
    })

    activeChild = child
    let spawnError = null

    child.on('error', (error) => {
      spawnError = error.message
    })
    child.on('close', (code, signal) => {
      activeChild = undefined
      resolve({ exitCode: code ?? 1, signal, error: spawnError })
    })
  })
}

const groupRuns = []
const failedGroups = []
const source = {
  sha: process.env.GITHUB_SHA,
  run: process.env.GITHUB_RUN_ID,
  attempt: process.env.GITHUB_RUN_ATTEMPT
}
const shard = process.env.FIELDSCOPE_HARVEST_SHARD
const selected = selectBrowserGroups(process.argv.slice(2), shard)
const directory =
  process.argv.length === 2 && process.env.FIELDSCOPE_HARVEST_DIRECTORY

let inventory

if (directory) {
  const file = path.join(artifactDirectory, 'harvest-inventory.json')

  fs.rmSync(file, { force: true })
  const files = selected
    .filter((group) => group.shards)
    .flatMap((group) => group.files)
  const discovery = await runPlaywright(
    [
      require.resolve('@playwright/test/cli'),
      'test',
      '--config',
      'playwright.config.ts',
      '--list',
      '--reporter=json',
      ...files
    ],
    { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: file }
  )

  if (discovery.exitCode !== 0 || receivedSignal) {
    throw new Error('Harvest browser discovery failed')
  }

  inventory = JSON.parse(fs.readFileSync(file, 'utf8'))
}

for (const [index, group] of selected.entries()) {
  if (group.shards && directory) {
    const reports = group.shards.map((id) =>
      JSON.parse(
        fs.readFileSync(path.join(directory, `report-${id}.json`), 'utf8')
      )
    )

    groupRuns.push(verifiedHarvestRun(group, reports, source, inventory))
    continue
  }

  const remainingTimeout = totalTimeoutMs - (Date.now() - startedAt)

  if (remainingTimeout <= 0 || receivedSignal) {
    failedGroups.push(group.name)
    groupRuns.push({
      group: group.name,
      exitCode: 1,
      error: receivedSignal ?? 'The 15 minute E2E suite budget expired.'
    })
    continue
  }

  const childReportPath = path.join(
    artifactDirectory,
    `${index}-${group.name}.json`
  )
  const outputDirectory = path.join(outputRoot, group.name)

  fs.rmSync(childReportPath, { force: true })
  const command = [
    require.resolve('@playwright/test/cli'),
    'test',
    '--config',
    'playwright.config.ts',
    ...group.files,
    ...(shard && group.shards.length > 1
      ? harvestShardArgs(Number(shard))
      : []),
    `--global-timeout=${remainingTimeout}`,
    '--reporter=line,json'
  ]
  const result = await runPlaywright(command, {
    ...process.env,
    TMPDIR: temporaryDirectory,
    TMP: temporaryDirectory,
    TEMP: temporaryDirectory,
    PLAYWRIGHT_OUTPUT_DIR: outputDirectory,
    PLAYWRIGHT_JSON_OUTPUT_FILE: childReportPath
  })

  let report = null
  let reportError = null

  try {
    report = JSON.parse(fs.readFileSync(childReportPath, 'utf8'))
  } catch (error) {
    reportError = error.message
  }

  const run = {
    group: group.name,
    exitCode: result.exitCode,
    error: result.error ?? reportError,
    report
  }

  groupRuns.push(run)
  const outcomes = report?.stats
    ? (report.stats.expected ?? 0) +
      (report.stats.unexpected ?? 0) +
      (report.stats.skipped ?? 0)
    : 0

  if (
    result.exitCode !== 0 ||
    result.error ||
    reportError ||
    !outcomes ||
    report?.errors?.length ||
    (report.stats?.unexpected ?? 0) > 0
  ) {
    failedGroups.push(group.name)
    process.stderr.write(
      `Asyra FieldScope E2E group failed or incomplete: ${group.name}; report ${childReportPath}\n`
    )
  } else {
    fs.rmSync(childReportPath, { force: true })
  }

  if (receivedSignal) {
    failedGroups.push(`interrupted-${receivedSignal}`)
    for (const pending of CI_E2E_GROUPS.slice(index + 1)) {
      groupRuns.push({
        group: pending.name,
        exitCode: 1,
        error: `Not started because the runner received ${receivedSignal}.`
      })
    }

    break
  }
}

const merged = mergePlaywrightReports(groupRuns)

if (shard) {
  merged.ci.source = source
  merged.ci.shard = selected[0].shards.find((id) => String(id) === shard)
}

fs.writeFileSync(reportPath, JSON.stringify(merged, null, 2))
if (failedGroups.length) {
  process.stderr.write(
    `Asyra FieldScope E2E incomplete groups: ${failedGroups.join(', ')}\n`
  )
  process.exitCode = 1
}
