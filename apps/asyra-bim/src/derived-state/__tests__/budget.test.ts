import { it, expect } from 'vitest'
import type { Core } from '@asyra/core'
import { ModelProjection } from '../model.js'
import { defaultMember, MemberKeys, type Member } from '../../domain/member.js'

it('maintains the canonical triangle total across geometry, pose, removal and replacement', () => {
  const projection = new ModelProjection({
    getCurrentWorkspaceId: () => 'workspace',

    getElementChildren: () => ({ elementIds: ['b'] }),

    getElementMetadata: () => ({
      childCount: 1,
      type: MemberKeys.component,
      name: 'Member'
    })
  } as unknown as Core)
  const members = new Map<string, Member>([['a', defaultMember]])

  projection.read = (id) => members.get(id)
  projection.refresh(['a'])
  expect(projection.triangleCount).toBe(12)
  members.set('a', { ...defaultMember, position: [4, 5, 6] })
  projection.refresh(['a'])
  expect(projection.triangleCount).toBe(12)
  members.set('a', {
    ...defaultMember,
    geometry: {
      kind: 'round',
      radius: 2,
      topRadius: 1,
      height: 3,
      tolerance: 0.01
    }
  })
  projection.refresh(['a'])
  expect(projection.triangleCount).toBe(
    (projection.rows.get('a')?.shape.indices.length ?? NaN) / 3
  )
  members.delete('a')
  members.set('b', defaultMember)
  projection.refresh()
  expect(projection.triangleCount).toBe(12)
  members.clear()
  projection.refresh(['b'])
  expect(projection.triangleCount).toBe(0)
  projection.dispose()
  expect(projection.triangleCount).toBe(0)
})
