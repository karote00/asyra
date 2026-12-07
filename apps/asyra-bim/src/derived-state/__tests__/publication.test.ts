import { it, expect, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { PROPS_ACTIONS, type PropsChange } from '@asyra/utils'
import { ModelProjection } from '../model.js'

it('resolves property payload identities, not canonical delivery target identities', () => {
  const lookup = vi.fn(() => ['member-1'])
  const core = {
    getPropertyOwnerElementIds: lookup,
    projectLocalComputedDataFromPropertyIds: vi.fn(),
    getElementData: vi.fn(() => undefined)
  } as unknown as Core
  const projection = new ModelProjection(core)

  projection.applyPropertyChanges([
    { action: PROPS_ACTIONS.UPDATE_PROPERTY, id: 'property-1' }
  ] as PropsChange[])
  expect(lookup).toHaveBeenCalledWith(['property-1'], { includeRetired: true })
  expect(core.getElementData).toHaveBeenCalledWith('member-1')
})

it('enumerates child identities once without reading every member twice', () => {
  const core = {
    getCurrentWorkspaceId: () => 'workspace',

    getElementMetadata: () => ({ childCount: 0 }),

    getElementChildren: vi.fn(() => ({ elementIds: [] })),
    getAllElementData: vi.fn(() => [])
  } as unknown as Core

  new ModelProjection(core).refresh()
  expect(core.getElementChildren).toHaveBeenCalledWith('workspace', 0, 1)
  expect(core.getAllElementData).not.toHaveBeenCalled()
})

it('enumerates nested containers once and reads each leaf once on full refresh', () => {
  const core = {
    getCurrentWorkspaceId: () => 'workspace',

    getElementMetadata: (id: string) => ({
      type: id === 'group' ? 'model-group' : 'model-member',
      childCount: 1
    }),

    getElementChildren: vi.fn((id: string) => ({
      elementIds: id === 'workspace' ? ['group'] : ['member']
    })),
    getElementData: vi.fn(() => undefined)
  } as unknown as Core

  new ModelProjection(core).refresh()
  expect(core.getElementChildren).toHaveBeenCalledTimes(2)
  expect(core.getElementData).toHaveBeenCalledTimes(1)
  expect(core.getElementData).toHaveBeenCalledWith('member')
})

it('unions nested group bounds from retained rows without preparing geometry', () => {
  const children = vi.fn((id: string) => ({
    elementIds: id === 'group' ? ['nested', 'a'] : ['b']
  }))
  const core = {
    getElementMetadata: (id: string) => ({
      type: ['group', 'nested'].includes(id) ? 'model-group' : 'model-member',
      childCount: 2
    }),

    getElementChildren: children
  } as unknown as Core
  const projection = new ModelProjection(core)

  projection.hierarchy.rows.set('group', {
    name: 'Group',
    parentId: '',
    depth: 0,
    group: true,
    children: ['nested', 'a'],
    members: ['b', 'a']
  })
  projection.rows.set('a', {
    bounds: { min: [-2, 1, 3], max: [2, 4, 5] }
  } as never)
  projection.rows.set('b', {
    bounds: { min: [0, -3, 2], max: [10, 8, 9] }
  } as never)
  expect(projection.readBounds('group')).toEqual({
    min: [-2, -3, 2],
    max: [10, 8, 9]
  })
  expect(children).not.toHaveBeenCalled()
  expect(projection.reads).toBe(0)
  projection.rows.clear()
  expect(projection.readBounds('group')).toBeNull()
  expect(projection.readBounds('missing')).toBeNull()
})

it('reads only the changed position and retains admitted member geometry for position publications', async () => {
  const { defaultMember, MemberKeys } = await import('../../domain/member.js')
  const { name, position: initialPosition, ...data } = defaultMember
  let position = initialPosition
  const computed = vi.fn((_id: string, fields?: readonly string[]) =>
    Object.fromEntries(
      (fields ?? Object.keys(data)).map((key) => [
        key,
        key === 'position' ? position : data[key as keyof typeof data]
      ])
    )
  )
  const core = {
    getElementData: () => ({ name, type: MemberKeys.component }),

    getElementComputedData: computed,

    getPropertyOwnerElementIds: () => ['member'],

    projectLocalComputedDataFromPropertyIds: vi.fn()
  } as unknown as Core
  const projection = new ModelProjection(core)

  projection.refresh(['member'])
  const before = projection.rows.get('member')

  if (!before) {
    throw new Error('Missing initial member')
  }

  computed.mockClear()
  position = [2, 3, 4]
  projection.applyPropertyChanges([
    { action: PROPS_ACTIONS.UPDATE_PROPERTY, id: 'property', key: 'position' }
  ] as PropsChange[])
  expect(computed).toHaveBeenCalledExactlyOnceWith('member', ['position'])
  expect(projection.rows.get('member')?.member.geometry).toBe(
    before.member.geometry
  )
  expect(projection.rows.get('member')?.shape).toBe(before.shape)
  expect(projection.rows.get('member')?.member.position).toEqual(position)
  expect(projection.triangleCount).toBe(12)
})

it('metadata visibility and lock changes do not read member geometry', async () => {
  const { SCENE_TREE_ACTIONS } = await import('@asyra/utils')
  const core = {
    getElementMetadata: () => ({ name: 'Member', lock: true, visible: false }),

    getElementData: vi.fn(() => undefined)
  } as unknown as Core
  const projection = new ModelProjection(core)

  projection.hierarchy.rows.set('member', {
    name: 'Member',
    parentId: '',
    depth: 0,
    group: false,
    members: ['member'],
    children: []
  })
  projection.applySceneChanges([
    {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
      id: 'member',
      changes: [
        { key: 'lock', before: false, after: true },
        { key: 'visible', before: true, after: false }
      ]
    }
  ] as never)
  expect(core.getElementData).not.toHaveBeenCalled()
  expect(projection.reads).toBe(0)
  expect(projection.hierarchy.isLocked('member')).toBe(true)
  expect(projection.hierarchy.isVisible('member')).toBe(false)
})
