import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import yaml from 'js-yaml'
import { checkHardwareRouting } from './ci-hardware.cases.mjs'

test('PR jobs cannot dispatch hardware, accept alternate commands or silence failures', () => {
  const workflow = yaml.load(readFileSync('.github/workflows/main.yml', 'utf8'))

  const bootstrap = readFileSync('scripts/ci/hosted/node-runtime.sh')

  // A command reference alone would admit unreviewed shell behavior.
  assert.equal(
    createHash('sha256').update(bootstrap).digest('hex'),
    '9a49881fe0a10c36cc1ae0f00102b321d6ef6b7d39fb3aebb835a813294c0389'
  )
  assert.deepEqual(workflow.env, { SOURCE_NODE: '24.22.3' })
  checkHardwareRouting(workflow)
  for (const change of [
    (jobs) => {
      jobs.validate.steps[0].run = 'exit 0'
    },
    (jobs) => {
      delete jobs.validate.steps[0].if
    },
    (jobs) => {
      jobs.validate.steps.push(jobs.validate.steps.shift())
    },
    (jobs) => {
      jobs.worker.steps.find((step) => step.run?.includes('corepack')).if =
        'true'
    },
    (jobs) => {
      jobs.worker.steps.find((step) => step.run?.startsWith('bash ')).if =
        'false'
    },
    (jobs) => {
      jobs.plan.steps.find((step) => step.run?.startsWith('bash ')).run =
        'bash other.sh'
    },
    (jobs) => {
      jobs.plan.steps.find((step) =>
        step.run?.endsWith('request.mjs plan')
      ).run = 'node scripts/ci/hosted/request.mjs worker'
    },
    (jobs) => {
      jobs.validate.steps.push({ run: 'exit 1' })
    },
    (jobs) => {
      jobs.validate.steps[0]['continue-on-error'] = true
    }
  ]) {
    const mutated = structuredClone(workflow)

    change(mutated.jobs)
    assert.throws(() => checkHardwareRouting(mutated))
  }

  for (const override of [
    { 'runs-on': ['self-hosted', 'gpu'] },
    { uses: './other.yml' },
    { 'continue-on-error': true },
    { steps: [{ run: 'yarn test' }] }
  ]) {
    const mutated = structuredClone(workflow)

    Object.assign(mutated.jobs.worker, override)
    assert.throws(() => checkHardwareRouting(mutated))
  }
})
