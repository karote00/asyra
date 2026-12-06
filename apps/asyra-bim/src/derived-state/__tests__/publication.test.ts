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
  expect(children).toHaveBeenCalledTimes(2)
  expect(projection.reads).toBe(0)
  projection.rows.clear()
  expect(projection.readBounds('group')).toBeNull()
  expect(projection.readBounds('missing')).toBeNull()
})
