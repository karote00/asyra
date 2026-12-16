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
