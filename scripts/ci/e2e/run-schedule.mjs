import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { digest } from '../planning/identity.mjs'
import {
  schedule,
  scheduleIdentity,
  verifySchedule,
  verifiedWeeklyJobs,
  weeklyCoverage
} from './schedule.mjs'

const env = process.env
const identity = scheduleIdentity(env)
const file = 'tmp/schedule/selection.json'
const command = process.argv[2]

assert.ok(
  ['schedule', 'workflow_dispatch'].includes(identity.event),
  'Expected a scheduled or manual run'
)

function emit(name, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value)

  assert.ok(text && !/[\r\n]/.test(text))
  fs.appendFileSync(env.GITHUB_OUTPUT, name + '=' + text + '\n')
}

function covered() {
  if (identity.event !== 'schedule' || env.CI_CADENCE !== 'daily') {
    return null
  }

  const api = (suffix) =>
    JSON.parse(
      execFileSync(
        'gh',
        ['api', 'repos/' + identity.repository + '/actions/' + suffix],
        { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }
      )
    )

  const current = api('runs/' + identity.run)

  assert.equal(current.head_sha, identity.integration)
  assert.equal(current.run_attempt, Number(identity.attempt))
  const candidates = api(
    'workflows/weekly.yml/runs?event=schedule&branch=main&per_page=10'
  ).workflow_runs
  const expected = { ...identity, created: current.created_at }

  for (const prior of candidates) {
    if (!weeklyCoverage(expected, prior)) {
      continue
    }

    const latest = api('runs/' + prior.id)

    if (
      weeklyCoverage(expected, latest) &&
      latest.run_attempt === prior.run_attempt
    ) {
      if (verifiedWeeklyJobs(latest, api)) {
        return latest.id
      }
    }
  }

  return null
}

function plan() {
  const weekly = covered()

  if (weekly) {
    console.log('Daily work already verified in weekly run ' + weekly)
    emit('covered', String(weekly))

    return
  }

  const profiles = JSON.parse(
    execFileSync(
      'python3',
      ['-B', 'apps/asyra-fieldscope/scripts/run-profile-groups.py', '--list'],
      { encoding: 'utf8' }
    )
  )
  const work = schedule(env.CI_CADENCE, identity, profiles)
  const stamp = digest(work)

  verifySchedule(work, identity, stamp)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(work), { flag: 'wx' })
  for (const [key, value] of Object.entries({
    stamp,
    design: work.design,
    workspace: work.workspace.map((_, i) => i),
    profiles: Object.entries(work.profiles).map(([group, files]) => ({
      group,
      files
    })),
    production: work.production,
    bim_browser_shards: work.bimBrowser.shards,
    bim_landmarks: work.bimLandmarks,
    bim_hardware: work.bimHardware
  })) {
    emit(key, value)
  }
}

function readSchedule() {
  const work = JSON.parse(fs.readFileSync(file, 'utf8'))

  verifySchedule(work, identity, env.SCHEDULE_DIGEST)

  return work
}

async function workspace() {
  const work = readSchedule()
  const n = Number(env.WORK_INDEX)

  assert.ok(Number.isSafeInteger(n) && String(n) === env.WORK_INDEX)
  const entry = work.workspace[n]

  assert.ok(entry, 'Missing scheduled workspace')
  const { workspaceCatalog } = await import('../../workspace-catalog.mjs')
  const { buildOnce, localBuildPlan } =
    await import('../local-workspace-builds.mjs')
  const { executeBrowser } = await import('../run-browser-workspace.mjs')
  const root = process.cwd()
  const catalog = workspaceCatalog(root)
  const names = new Set(catalog.map((row) => row.name))
  const graph = catalog.map((row) => ({
    ...row,
    directory: row.dir,
    dependencies: [...row.dependencies].filter((name) => names.has(name))
  }))

  assert.equal(
    graph.find((row) => row.name === entry.name)?.directory,
    entry.directory
  )
  const builds = localBuildPlan(graph, [entry.name])

  buildOnce(builds, root)
  env.WORKSPACE_CHECK_RESULTS_DIRECTORY = path.resolve('tmp/schedule/results')
  env.SCHEDULED_BROWSER_CADENCE = work.cadence
  const selection = {
    mode: entry.kind === 'consumer' ? 'full' : 'related',
    inputs: entry.files
  }
  const result = await executeBrowser(entry, entry.task, selection, {
    artifactId: 'scheduled-' + n
  })

  assert.deepEqual(result.inputs, entry.files)
  console.log(
    JSON.stringify({
      directory: entry.directory,
      identity,
      builds: builds.tasks,
      result
    })
  )
}

function verify() {
  const work = readSchedule()
  const results = JSON.parse(env.SCHEDULE_RESULTS)
  const required = [
    'scope',
    'workspace',
    'design-e2e',
    'production-artifacts',
    'bim-browser',
    'bim-landmarks',
    'source'
  ]

  for (const id of required) {
    assert.equal(results[id]?.result, 'success', id)
  }

  assert.equal(
    results.profiles.result,
    Object.keys(work.profiles).length ? 'success' : 'skipped'
  )
  for (const id of [
    'design-result',
    'collaboration-result',
    'render-contracts-result'
  ]) {
    assert.equal(results['design-e2e'].outputs[id], 'success', id)
  }

  const hardware =
    identity.ref === 'refs/heads/main' &&
    env.BIM_GPU_CI === 'true' &&
    work.bimHardware.length > 0

  assert.equal(
    results['bim-performance'].result,
    hardware ? 'success' : 'skipped'
  )
  console.log(
    JSON.stringify({
      identity,
      cadence: work.cadence,
      stamp: env.SCHEDULE_DIGEST,
      hardware: hardware ? 'passed' : 'not requested'
    })
  )
}

if (command === 'plan') {
  plan()
} else if (command === 'workspace') {
  await workspace()
} else if (command === 'verify') {
  verify()
} else {
  throw new Error('Unknown scheduled command')
}
