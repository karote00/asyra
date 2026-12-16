import assert from 'node:assert/strict'
import fs from 'node:fs'
import { scheduledEvent } from '../planning/events.mjs'
import {
  runtimeInfo,
  planJob,
  receivedPlan,
  runWorker,
  verifyJobs
} from './jobs.mjs'

const env = process.env
const cadence = env.CI_CADENCE

assert.ok(
  env.GITHUB_EVENT_NAME === 'workflow_dispatch' ||
    (env.GITHUB_EVENT_NAME === 'schedule' &&
      ['daily', 'weekly'].includes(cadence))
)
assert.ok(['daily', 'weekly', 'release', 'full'].includes(cadence))
const event = cadence === 'daily' ? 'daily' : 'weekly'
const identity = scheduledEvent(runtimeInfo(env), event, env.RUN_CREATED)
const dir = 'tmp/source'

fs.mkdirSync(dir, { recursive: true })
const step = process.argv[2]

if (step === 'plan') {
  const plan = await planJob(dir, { identity })

  assert.ok(plan.execute.length && plan.groups.length)
} else {
  const plan = receivedPlan(dir, identity, env)

  if (step === 'worker') {
    await runWorker(dir, plan, env.GROUP_ID)
  } else {
    assert.equal(step, 'verify')
    const result = await verifyJobs(dir, plan, identity, env.WORKERS)

    assert.ok(result.outcomes.length && result.conclusion === 'success')
  }
}
