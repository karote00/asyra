import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { SpatialFieldKeys } from '@asyra/preset/spatial'
import { memberFixture } from '../../render-layers/__tests__/member-fixture.js'
import { HierarchyProjection } from '../hierarchy.js'

it('forwards every position by reference without reads or writes to a second presentation model', () => {
  const { add, update, field, model, markBounds, dispose } = memberFixture()
  const a = add('a'),
    b = add('b')
  const write = vi.spyOn(a.children[0], 'update')
  const sibling = vi.spyOn(b.children[0], 'update')
  const read = vi.spyOn(model.rows, 'get')
  const prepare = vi.spyOn(model, 'prepareGraphic')
  const positions = [
    [2, 3, 4],
    [5, 6, 7],
    [0, 0, 0]
  ] as const

  field.mockClear()
  markBounds.mockClear()
  for (const position of positions) {
    update('a', 'position', position)
  }

  expect(field).not.toHaveBeenCalled()
  expect(prepare).not.toHaveBeenCalled()
  expect(read).not.toHaveBeenCalled()
  expect(sibling).not.toHaveBeenCalled()
  expect(markBounds.mock.calls).toEqual([['a'], ['a'], ['a']])
  expect(write).toHaveBeenCalledTimes(3)
  positions.forEach((p, i) => {
    const [detail] = write.mock.calls[i]

    expect(Object.keys(detail)).toEqual([SpatialFieldKeys.position])
    expect(detail[SpatialFieldKeys.position]).toBe(p)
  })
  dispose()
})

it('isolates mixed details and reads only current coordinates when resolving a translated box', () => {
  const { add, update, field, model, dispose } = memberFixture()
  const a = add('a'),
    b = add('b')
  const write = vi.spyOn(a.children[0], 'update')
  const other = vi.spyOn(b.children[0], 'update')
  const prepare = vi.spyOn(model.preparation, 'prepare')
  const before = model.readBounds('a')

  if (!before) {
    throw new Error('Missing member bounds')
  }

  const rotation = [0, 1, 0, 0] as const

  update('b', 'rotation', rotation)
  field.mockClear()
  const position = [2, 3, 4] as const

  update('a', 'position', position)
  update('b', 'fill', { color: '#abcdef', opacity: 1 })
  expect(write).toHaveBeenCalledExactlyOnceWith({
    [SpatialFieldKeys.position]: position
  })
  expect(other.mock.calls).toEqual([
    [{ [SpatialFieldKeys.rotation]: rotation }],
    [{ [SpatialFieldKeys.color]: 0xabcdef }]
  ])
  expect(field).not.toHaveBeenCalled()
  expect(model.readBounds('a')).toEqual({
    min: before.min.map((v, i) => v + position[i]),
    max: before.max.map((v, i) => v + position[i])
  })
  expect(field.mock.calls).toEqual([['a', 'position']])
  expect(prepare).not.toHaveBeenCalled()
  dispose()
})

it('cannot invent graphics or resolve properties for absent members', () => {
  const { model, field, dispose } = memberFixture()

  expect(model.rows.get('unknown')).toBeUndefined()
  expect(model.readBounds('unknown')).toBeNull()
  expect(field).not.toHaveBeenCalled()
  dispose()
})

it('unions nested group bounds with selected leaves without reading geometry', () => {
  const { add, update, model, field, dispose } = memberFixture()

  add('a')
  add('b')
  add('c')
  const origin = model.readBounds('a')

  if (!origin) {
    throw new Error('Missing member bounds')
  }

  model.hierarchy.rows.set('group', {
    name: 'Group',
    parentId: '',
    depth: 0,
    group: true,
    children: ['nested', 'a'],
    members: ['b', 'a']
  })
  update('b', 'position', [-10, 0, 1])
  update('c', 'position', [5, 0, 0])
  field.mockClear()
  expect(model.readBounds(['group', 'c'])).toEqual({
    min: [origin.min[0] - 10, origin.min[1], origin.min[2]],
    max: [origin.max[0] + 5, origin.max[1], origin.max[2] + 1]
  })
  expect(field.mock.calls).toEqual([
    ['b', 'position'],
    ['a', 'position'],
    ['c', 'position']
  ])
  dispose()
})

it('enumerates child identities once without reading every member twice', () => {
  const core = {
    getCurrentWorkspaceId: () => 'workspace',

    getElementMetadata: () => ({ childCount: 0 }),

    getElementChildren: vi.fn(() => ({ elementIds: [] })),
    getAllElementData: vi.fn(() => [])
  } as unknown as Core

  new HierarchyProjection(core).reset()
  expect(core.getElementChildren).toHaveBeenCalledWith('workspace', 0, 1)
  expect(core.getAllElementData).not.toHaveBeenCalled()
})

it('enumerates nested containers once and does not read leaf data on full refresh', () => {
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

  new HierarchyProjection(core).reset()
  expect(core.getElementChildren).toHaveBeenCalledTimes(2)
  expect(core.getElementData).not.toHaveBeenCalled()
})

it('metadata visibility and lock changes do not read member geometry', async () => {
  const { SCENE_TREE_ACTIONS } = await import('@asyra/utils')
  const core = {
    getElementMetadata: () => ({ name: 'Member', lock: true, visible: false }),

    getElementData: vi.fn(() => undefined)
  } as unknown as Core
  const projection = new HierarchyProjection(core)

  projection.rows.set('member', {
    name: 'Member',
    parentId: '',
    depth: 0,
    group: false,
    members: ['member'],
    children: []
  })
  projection.apply([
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

  expect(projection.isLocked('member')).toBe(true)
  expect(projection.isVisible('member')).toBe(false)
})
