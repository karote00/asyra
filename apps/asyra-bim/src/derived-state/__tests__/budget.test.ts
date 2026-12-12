import { it, expect } from 'vitest'
import { SCENE_TREE_ACTIONS } from '@asyra/utils'
import { memberFixture } from '../../render-layers/__tests__/member-fixture.js'

it('maintains the canonical triangle total across geometry, pose, removal and replacement', () => {
  const { model, add, update, members, dispose } = memberFixture()

  add('a')
  expect(model.triangleCount).toBe(12)
  update('a', 'position', [4, 5, 6])
  expect(model.triangleCount).toBe(12)
  update('a', 'geometry', {
    kind: 'round',
    radius: 2,
    topRadius: 1,
    height: 3,
    tolerance: 0.01
  })
  expect(model.triangleCount).toBe(
    (model.rows.get('a')?.shape.indices.length ?? NaN) / 3
  )
  members.delete('a')
  model.hierarchy.apply([
    { action: SCENE_TREE_ACTIONS.REMOVE_ELEMENT, data: { id: 'a' } }
  ] as never)
  expect(model.triangleCount).toBe(0)
  add('b')
  expect(model.triangleCount).toBe(12)
  model.reset()
  expect(model.rows.get('b')).toBeUndefined()
  expect(model.triangleCount).toBe(0)
  add('c')
  expect(model.triangleCount).toBe(12)
  dispose()
  expect(model.triangleCount).toBe(0)
})
