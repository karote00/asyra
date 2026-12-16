import assert from 'node:assert/strict'

export function checkHardwareRouting(workflow) {
  for (const job of Object.values(workflow.jobs)) {
    assert.equal(job['runs-on'], 'ubuntu-latest')
    assert.equal(job.uses, undefined)
    assert.equal(job.services, undefined)
    assert.equal(job.container, undefined)
    assert.equal(job.environment, undefined)
    assert.equal(job['continue-on-error'], undefined)
    for (const step of job.steps) {
      assert.equal(step['continue-on-error'], undefined)
      assert.ok(!step.shell)
      if (step.run) {
        assert.match(
          step.run,
          /^(?:corepack enable && corepack install|node scripts\/ci\/hosted\/request\.mjs (?:plan|worker|verify))$/
        )
      }
    }
  }
}
