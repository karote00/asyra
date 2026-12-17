import assert from 'node:assert/strict'
import test from 'node:test'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { example, operation } from './plan-examples.mjs'
import { packPlan, unpackPlan } from '../../ci/planning/dispatch.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
test('the matrix carries only bounded IDs for large plans and never truncates a contract', () => {
  const rows = Array.from({ length: 541 }, (_, n) =>
    operation('test-' + n, ['app.ts'], { context: 'z'.repeat(2200) })
  )
  const plan = planCandidate(
    example(
      { 'app.ts': 'new' },
      {
        compile: (s) =>
          operationGraph({ files: [...s.entries.keys()], declarations: rows })
      }
    )
  )
  const { output, content } = packPlan(plan)

  assert.deepEqual(output.groups, ['g0'])
  assert.ok(content.length > 1024 * 1024)
  assert.ok(JSON.stringify(output).length < 4096)
  assert.deepEqual(
    plan.groups.flatMap((g) => g.operations).sort(),
    rows.map((row) => row.id).sort()
  )
  assert.deepEqual(unpackPlan(content, output), plan)
  assert.throws(() => unpackPlan(content.replace('test-1', 'test-X'), output))
  assert.throws(() => unpackPlan(content, { ...output, groups: [] }))
  assert.throws(() => plan.groups[0].operations.push('hidden'))
})
test('zero work produces zero groups and the same artifact verification rules', () => {
  const empty = planCandidate(example())
  const { output, content } = packPlan(empty)

  assert.deepEqual(unpackPlan(content, output).groups, [])
  assert.throws(() => unpackPlan(content, { ...output, artifact: 'another' }))
})

test('one small tooling edit co-locates its independent file checks and Node contract without expanding the file list', () => {
  const rows = ['eslint', 'dependency', 'naming', 'node'].map((r) =>
    operation(r, ['app.ts'], {
      runner: r,
      args: r === 'node' ? ['--test', 'app.ts'] : ['app.ts'],
      tools: ['eslint', 'dependency'].includes(r) ? [r] : []
    })
  )
  const plan = planCandidate(
    example(
      { 'app.ts': 'new' },
      {
        compile: (s) =>
          operationGraph({ files: [...s.entries.keys()], declarations: rows })
      }
    )
  )

  assert.deepEqual(plan.groups, [{ id: 'g0', operations: plan.execute }])
})
