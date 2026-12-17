import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { digest } from '../planning/identity.mjs'
import { validArtifactPartition } from '../../production-artifact-targets.mjs'
import { scheduledFiles, validSelection } from '../browser-policy.cjs'
import {
  testCadence as policy,
  bimBrowserSelection,
  bimHardwareSelection,
  partitionBimBrowser,
  partitionLandmarkProofs
} from '../../ci-cadence.mjs'

const owner = 'apps/asyra-bim'
const groups = ['heavy', 'source', 'remaining']

const positive = (value) =>
  /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))

const taipei = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' })

export function weeklyCoverage(expected, prior) {
  return (
    expected.event === 'schedule' &&
    prior?.event === 'schedule' &&
    prior.path === '.github/workflows/weekly.yml' &&
    prior.head_branch === 'main' &&
    expected.ref === 'refs/heads/main' &&
    prior.head_repository?.full_name === expected.repository &&
    prior.head_sha === expected.integration &&
    prior.status === 'completed' &&
    prior.conclusion === 'success' &&
    positive(prior.run_attempt) &&
    positive(prior.id) &&
    Number(prior.id) < Number(expected.run) &&
    Number.isFinite(Date.parse(prior.created_at)) &&
    Date.parse(prior.created_at) <= Date.parse(expected.created) &&
    taipei.format(new Date(prior.created_at)) ===
      taipei.format(new Date(expected.created))
  )
}

export function verifiedWeeklyJobs(run, api) {
  const prefix =
    'runs/' +
    run.id +
    '/attempts/' +
    run.run_attempt +
    '/jobs?per_page=100&page='
  let page = 1
  let total = 0

  do {
    const result = api(prefix + page)

    total = result.total_count
    if (!Number.isSafeInteger(total) || !result.jobs.length) {
      return false
    }

    if (
      result.jobs.some(
        (job) =>
          job.run_id === run.id &&
          job.run_attempt === run.run_attempt &&
          job.name.endsWith('/ Verify scheduled coverage') &&
          job.conclusion === 'success'
      )
    ) {
      return true
    }

    page++
  } while ((page - 1) * 100 < total)

  return false
}

function admit(cadence, identity) {
  assert.ok(['daily', 'weekly', 'release', 'full'].includes(cadence))
  assert.ok(
    identity.event === 'workflow_dispatch' ||
      (identity.event === 'schedule' && ['daily', 'weekly'].includes(cadence))
  )
  assert.match(identity.repository, /^[\w.-]+\/[\w.-]+$/)
  assert.match(identity.ref, /^refs\/(heads|tags)\/.+/)
  assert.match(identity.integration, /^[a-f0-9]{40}$/)
  assert.ok(positive(identity.run) && positive(identity.attempt))
}

export function verifySchedule(plan, identity, stamp) {
  assert.equal(plan.version, 1)
  admit(plan.cadence, identity)
  assert.deepEqual(plan.identity, identity)
  assert.equal(digest(plan), stamp)

  return stamp
}

function profileGroups(cadence, inventory) {
  const expected = groups.flatMap((key) => {
    assert.ok(Array.isArray(inventory[key]))

    return inventory[key]
  })

  assert.ok(
    expected.every((file) => typeof file === 'string' && file.length > 0)
  )
  assert.deepEqual([...new Set(expected)].sort(), [...expected].sort())
  assert.deepEqual([...inventory.all].sort(), [...expected].sort())
  const { daily, weekly } = policy.profiles

  assert.deepEqual([...daily, ...weekly].sort(), [...groups].sort())

  return Object.fromEntries(
    (cadence === 'daily' ? daily : groups)
      .filter((k) => inventory[k].length)
      .map((k) => [k, inventory[k]])
  )
}

function browserWorkspaces(cadence) {
  const consumers = policy.browserChecks.consumerWorkspaces
  const work = []
  const directories = [
    ...Object.keys(policy.browser).filter(
      (dir) => policy.browser[dir].runner === 'workspace'
    ),
    ...consumers
  ]

  assert.equal(new Set(directories).size, directories.length)
  for (const directory of directories) {
    const { name, scripts } = JSON.parse(
      readFileSync(directory + '/package.json', 'utf8')
    )
    const consumer = consumers.includes(directory)
    const task = consumer ? 'test:e2e:consumer' : 'test:e2e:ci'

    assert.ok(scripts[task] && /^@asyra\/[\w-]+$/.test(name))
    const files = consumer ? [] : scheduledFiles(directory, cadence)

    if (!consumer) {
      assert.ok(validSelection('related', files, cadence, directory))
      for (const file of files) {
        assert.ok(existsSync(file), 'Missing scheduled file - ' + file)
      }
    }

    const batches = policy.browser[directory]?.fullSceneFiles
      ? files.map((file) => [file])
      : [files]

    for (const batch of batches) {
      work.push({
        directory,
        name,
        task,
        files: batch,
        kind: consumer ? 'consumer' : 'playwright'
      })
    }
  }

  return work
}

export function schedule(cadence, identity, inventory) {
  admit(cadence, identity)
  const matrix = [
    {
      directory: owner,
      e2eSelection: bimBrowserSelection(cadence, process.cwd())
    }
  ]
  const bimLandmarks = partitionLandmarkProofs(matrix, cadence)
  const bimBrowser = partitionBimBrowser(matrix, cadence)

  assert.ok(
    bimBrowser.files.length && bimBrowser.shards.length && bimLandmarks.length
  )
  const { bimHardware } = bimHardwareSelection([], cadence)
  const production = [
    ...policy.production.daily,
    ...(cadence === 'daily' ? [] : policy.production.weekly)
  ]

  assert.ok(
    production.length &&
      validArtifactPartition({ apps: production, postMergeApps: [] })
  )

  return {
    version: 1,
    cadence,
    identity,
    bimLandmarks,
    bimBrowser,
    bimHardware,
    production,
    profiles: profileGroups(cadence, inventory),
    workspace: browserWorkspaces(cadence),
    design: policy.e2eSuites.map(({ id }) => id)
  }
}

export function scheduleIdentity(env) {
  const {
    GITHUB_REPOSITORY: repository,
    GITHUB_SHA: integration,
    GITHUB_RUN_ID: run,
    GITHUB_RUN_ATTEMPT: attempt,
    GITHUB_EVENT_NAME: event,
    GITHUB_REF: ref
  } = env

  return { repository, integration, run, attempt, event, ref }
}
