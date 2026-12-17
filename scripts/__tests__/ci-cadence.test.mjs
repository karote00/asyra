import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import yaml from 'js-yaml'
import { checkHardwareRouting } from './ci-hardware.cases.mjs'

test('PR jobs cannot dispatch hardware, accept alternate commands or silence failures', () => {
  const workflow = yaml.safeLoad(
    readFileSync('.github/workflows/main.yml', 'utf8')
  )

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
      jobs.plan.steps.find((step) => step.run).run =
        'node scripts/ci/hosted/request.mjs worker'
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
