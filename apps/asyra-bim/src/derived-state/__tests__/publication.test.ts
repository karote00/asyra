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

    getElementChildren: vi.fn(() => ({ elementIds: [] })),
    getAllElementData: vi.fn(() => [])
  } as unknown as Core

  new ModelProjection(core).refresh()
  expect(core.getElementChildren).toHaveBeenCalledWith('workspace', 0, 10000)
  expect(core.getAllElementData).not.toHaveBeenCalled()
})
