import { condition } from '../../.github/__tests__/workflow-values.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import yaml from 'js-yaml'

const main = yaml.load(
  readFileSync('.github/workflows/main-integration.yml', 'utf8')
)

test('main is a serial first-parent integration queue with no route into PR jobs', () => {
  assert.deepEqual(main.on, { push: { branches: ['main'] } })
  assert.equal(main.concurrency['cancel-in-progress'], false)
  const { scope, checkpoint } = main.jobs

  assert.deepEqual(Object.keys(main.jobs).sort(), [
    'checkpoint',
    'post-merge-integration',
    'scope'
  ])
  assert.deepEqual(
    scope.steps.flatMap((step) => step.run ?? []),
    ['node scripts/ci/main-integration.mjs']
  )
  assert.equal(scope.steps[0].with['fetch-depth'], 0)
  assert.equal(scope.steps[0].with['persist-credentials'], false)
  assert.deepEqual(checkpoint.needs, ['scope', 'post-merge-integration'])
  assert.equal(condition(checkpoint.if), '!cancelled()')
  assert.equal(
    checkpoint.steps[0].env.RESULT,
    '${{ needs.post-merge-integration.result }}'
  )
  assert.equal(checkpoint.steps[0].env.ADMISSION, '${{ needs.scope.result }}')
})
