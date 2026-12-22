import { condition } from '../../.github/__tests__/workflow-values.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import yaml from 'js-yaml'

const source = readFileSync('.github/workflows/main.yml', 'utf8')
const workflow = yaml.load(source)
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
  assert.equal(
    condition(jobs.plan.if),
    'github.event.pull_request.draft == false'
  )
  assert.equal(jobs.worker.needs, 'plan')
  assert.equal(condition(jobs.worker.if), "needs.plan.outputs.groups != '[]'")
  assert.deepEqual(jobs.worker.strategy.matrix, {
    id: '${{ fromJSON(needs.plan.outputs.groups) }}'
  })
  assert.equal(jobs.worker.strategy['fail-fast'], false)
  assert.equal(
    jobs.plan.outputs.large_groups,
    '${{ steps.plan.outputs.large_groups }}'
  )
  assert.deepEqual(jobs.validate.needs, ['plan', 'worker'])
  assert.equal(
    condition(jobs.validate.if),
    '!cancelled() && github.event.pull_request.draft == false'
  )
  assert.equal(jobs.validate.env.WORKERS, '${{ needs.worker.result }}')
  assert.equal(jobs.validate.name, 'validate')
})

test('read-only jobs transfer one immutable plan through pinned actions and publish verified evidence', () => {
  assert.deepEqual(workflow.permissions, {
    contents: 'read',
    actions: 'read',
    'pull-requests': 'read'
  })
  for (const [id, job] of Object.entries(jobs)) {
    assert.equal(job.permissions, undefined)
    if (id === 'worker') {
      assert.equal(
        job['timeout-minutes'],
        '${{ contains(fromJSON(needs.plan.outputs.large_groups), matrix.id) && 180 || 60 }}'
      )
    } else {
      assert.equal(job['timeout-minutes'], 15)
    }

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
    if (id === 'plan') {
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
  const artifacts = jobs.plan.steps.filter((step) => step.with?.name)
  const bundle = artifacts.find((step) =>
    step.with.name.startsWith('source-plan-')
  ).with.path
  const index = artifacts.find((step) =>
    step.with.name.startsWith('source-index-')
  ).with.path

  assert.ok(
    bundle.includes('tmp/source/runtime.zip') && !bundle.includes('parser.zip')
  )
  assert.equal(index.trim(), 'tmp/source/syntax.gz')
  const parser = artifacts.find((step) =>
    step.with.name.startsWith('source-parser-')
  )

  assert.equal(parser.with.name, 'source-parser-${{ github.run_attempt }}')
  assert.equal(parser.with.path, 'tmp/source/parser.zip')
  assert.equal(condition(parser.if), "steps.plan.outputs.parser == 'install'")
  assert.equal(parser.with['if-no-files-found'], 'error')
  const standalone = jobs.worker.steps.find(
    (s) => s.with?.path === 'tmp/source/standalone/'
  )

  assert.equal(
    condition(standalone.if),
    "steps.execute.outputs.standalone == 'true'"
  )
  assert.equal(
    standalone.with.name,
    'source-standalone-${{ github.run_attempt }}-${{ matrix.id }}'
  )
  assert.equal(standalone.with['if-no-files-found'], 'error')
  const publish = jobs.validate.steps.at(-1)

  assert.equal(publish.name, 'Publish source evidence')
  assert.equal(publish.if, undefined)
  assert.equal(publish.with['if-no-files-found'], 'error')
})

test('Dependabot checks pinned GitHub Actions weekly at the repository root', () => {
  const policy = yaml.load(readFileSync('.github/dependabot.yml', 'utf8'))

  assert.ok(
    policy.updates.some(
      (row) =>
        row['package-ecosystem'] === 'github-actions' &&
        row.directory === '/' &&
        row.schedule.interval === 'weekly'
    )
  )
})
