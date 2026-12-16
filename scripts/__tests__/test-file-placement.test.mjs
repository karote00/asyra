import assert from 'node:assert/strict'
import test from 'node:test'
import { validatePlacement } from '../ci/operations/placement.mjs'

test('placement is independent of owner names and rejects unassigned browser paths', () => {
  const assigned = new Map()
  const unit = 'packages/new/src/__tests__/thing.test.ts'

  for (const [owner, runner, dir] of [
    ['apps/new', 'browser', 'e2e'],
    ['create-app/new', 'archive', 'template/e2e']
  ]) {
    const file = owner + '/' + dir + '/valid.spec.ts'

    assert.throws(() => validatePlacement([file], assigned), /Tests belong/)
    assigned.set(file, { owner, runner })
  }

  const files = [unit, ...assigned.keys()]

  assert.doesNotThrow(() => validatePlacement(files, assigned))
  for (const invalid of [
    'apps/another/e2e/mistake.spec.ts',
    'apps/new/src/example.test.ts',
    'create-app/new/template/src/example.test.ts',
    'packages/new/src/e2e/a.spec.mts'
  ]) {
    assert.throws(
      () => validatePlacement([...files, invalid], assigned),
      /Tests belong/
    )
  }
})

test('an active plan and completed record cannot share the same name', () => {
  const base = 'docs/ai/framework/plans/'
  const active = base + 'source.md'
  const completed = base + 'completed/source.md'

  assert.doesNotThrow(() =>
    validatePlacement([active, base + 'completed/another.md'], new Map())
  )
  assert.throws(
    () => validatePlacement([active, completed], new Map()),
    /Completed plan/
  )
})
