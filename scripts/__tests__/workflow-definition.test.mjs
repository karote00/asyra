import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import yaml from 'js-yaml'

const source = readFileSync('.github/workflows/main.yml', 'utf8')
const workflow = yaml.safeLoad(source)
const { jobs } = workflow

test('only ready PR events admit a single source plan and cancel obsolete work', () => {
  assert.deepEqual(workflow.on, {
    pull_request: {
      types: ['opened', 'synchronize', 'reopened', 'ready_for_review']
    }
  })
  assert.deepEqual(workflow.concurrency, {
    group: 'source-pr-${{ github.event.pull_request.number }}',
    'cancel-in-progress': true
  })
  assert.deepEqual(Object.keys(jobs).sort(), ['plan', 'validate', 'worker'])
  assert.equal(jobs.plan.if, 'github.event.pull_request.draft == false')
  assert.equal(jobs.worker.needs, 'plan')
  assert.equal(jobs.worker.if, "needs.plan.outputs.groups != '[]'")
  assert.deepEqual(jobs.worker.strategy.matrix, {
    id: '${{ fromJSON(needs.plan.outputs.groups) }}'
  })
  assert.equal(jobs.worker.strategy['fail-fast'], false)
  assert.deepEqual(jobs.validate.needs, ['plan', 'worker'])
  assert.equal(
    jobs.validate.if,
    '${{ !cancelled() && github.event.pull_request.draft == false }}'
  )
  assert.equal(jobs.validate.env.WORKERS, '${{ needs.worker.result }}')
  assert.equal(jobs.validate.name, 'validate')
})

test('read-only jobs consume exactly one immutable plan and only the designated executable for their role', () => {
  assert.deepEqual(workflow.permissions, {
    contents: 'read',
    actions: 'read',
    'pull-requests': 'read'
  })
  for (const [id, job] of Object.entries(jobs)) {
    assert.equal(job.permissions, undefined)
    assert.equal(job.uses, undefined)
    assert.equal(job['runs-on'], 'ubuntu-latest')
    assert.ok(job['timeout-minutes'] > 0)
    const commands = job.steps
      .filter((step) => step.run)
      .map(({ run, if: condition }) => [run, condition])
    const role = id === 'validate' ? 'verify' : id

    assert.deepEqual(commands, [
      ...(role === 'verify'
        ? [
            [
              'exit 1',
              "needs.plan.result != 'success' || (needs.worker.result != 'success' && needs.worker.result != 'skipped')"
            ]
          ]
        : []),
      ...(role === 'worker'
        ? [
            [
              'corepack enable && corepack install',
              'contains(fromJSON(needs.plan.outputs.yarn), matrix.id)'
            ]
          ]
        : []),
      ['node scripts/ci/hosted/request.mjs ' + role, undefined]
    ])
    const actions = job.steps.filter((step) => step.uses)

    for (const step of actions) {
      assert.match(
        step.uses,
        /^actions\/(checkout|setup-node|upload-artifact|download-artifact)@[a-f0-9]{40}$/
      )
    }

    const checkout = actions[0].with

    assert.equal(checkout['persist-credentials'], false)
    assert.equal(checkout['fetch-depth'], 2)
    assert.equal(checkout['sparse-checkout-cone-mode'], false)
    assert.equal(
      checkout['sparse-checkout'],
      jobs.plan.steps[0].with['sparse-checkout']
    )
    if (role === 'plan') {
      continue
    }

    assert.equal(job.env.PLAN_TOKEN, '${{ needs.plan.outputs.token }}')
    assert.equal(job.env.RESOURCE_DIGEST, '${{ needs.plan.outputs.resources }}')
    assert.equal(job.env.PARSER_DIGEST, '${{ needs.plan.outputs.runtime }}')
    assert.equal(
      actions.filter(
        (step) => step.with?.name === 'source-plan-${{ github.run_attempt }}'
      ).length,
      1
    )
  }

  assert.equal(jobs.plan.outputs.yarn, '${{ steps.plan.outputs.yarn }}')
  assert.equal(jobs.validate.steps[0].run, 'exit 1')
  const publish = jobs.validate.steps.at(-1)

  assert.equal(publish.name, 'Publish source evidence')
  assert.equal(publish.if, undefined)
  assert.equal(publish.with['if-no-files-found'], 'error')
})

test('Dependabot checks pinned GitHub Actions weekly at the repository root', () => {
  const policy = yaml.safeLoad(readFileSync('.github/dependabot.yml', 'utf8'))

  assert.ok(
    policy.updates.some(
      (row) =>
        row['package-ecosystem'] === 'github-actions' &&
        row.directory === '/' &&
        row.schedule.interval === 'weekly'
    )
  )
})
