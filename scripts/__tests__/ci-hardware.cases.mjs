import {
  blocking,
  condition
} from '../../.github/__tests__/workflow-values.mjs'
import assert from 'node:assert/strict'

const bootstrap = ['bash scripts/ci/hosted/node-runtime.sh', undefined]

const commands = {
  plan: [bootstrap, ['node scripts/ci/hosted/request.mjs plan', undefined]],
  worker: [
    bootstrap,
    [
      'corepack enable && corepack install',
      'contains(fromJSON(needs.plan.outputs.yarn), matrix.id)'
    ],
    ['node scripts/ci/hosted/request.mjs worker', undefined]
  ],
  validate: [
    [
      'exit 1',
      "needs.plan.result != 'success' || (needs.worker.result != 'success' && needs.worker.result != 'skipped')"
    ],
    bootstrap,
    ['node scripts/ci/hosted/request.mjs verify', undefined]
  ]
}

export function checkHardwareRouting({ jobs }) {
  assert.deepEqual(Object.keys(jobs).sort(), Object.keys(commands).sort())
  for (const [name, job] of Object.entries(jobs)) {
    assert.equal(job['runs-on'], 'ubuntu-latest')
    assert.equal(job.uses, undefined)
    assert.equal(job.services, undefined)
    assert.equal(job.container, undefined)
    assert.equal(job.environment, undefined)
    blocking(job, name)
    const actual = []

    for (const step of job.steps) {
      blocking(step, name)
      assert.equal(step.shell, undefined)
      assert.notEqual(Object.hasOwn(step, 'uses'), Object.hasOwn(step, 'run'))
      if (Object.hasOwn(step, 'run')) {
        actual.push([step.run, condition(step.if)])
      }
    }

    assert.deepEqual(actual, commands[name], name)
  }

  assert.equal(jobs.validate.steps[0].run, commands.validate[0][0])
}
