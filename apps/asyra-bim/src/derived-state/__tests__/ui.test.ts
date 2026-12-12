import { beforeEach, expect, it, vi } from 'vitest'
import initialCore, { type Core } from '@asyra/core'
import { MIXED_STRING, SCENE_TREE_ACTIONS } from '@asyra/utils'
import { registerModelUI, inspectorFieldKey } from '../ui.js'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'
import { defaultMember, type Member } from '../../domain/member.js'
import { ViewKeys } from '../../init/view-keys.js'

const { uiContext } = initialCore.getPresetDependencies()

beforeEach(() => uiContext.registry.resetRuntime())

const setup = (members: Member[]) => {
  const ids = members.map((_, index) => String(index))
  const rows = new Map(ids.map((id, i) => [id, { member: members[i] }]))
  const hierarchy = {
    rows: new Map(ids.map((id) => [id, { members: [id], group: false }])),
    isLocked: vi.fn(() => false)
  }
  const model = {
    rows,
    hierarchy,
    readObjectExtents: vi.fn(() => [2, 3, 4])
  } as unknown as MemberGeometry
  const core = {
    defineUIProperty: uiContext.registerProperty.bind(uiContext),
    getUIProperty: uiContext.get.bind(uiContext)
  } as unknown as Core

  registerModelUI(core, model)
  const context = {
    selectedIds: new Set(ids),
    elements: members.map((member, index) => ({
      ...member,
      id: ids[index]
    })) as never[]
  }

  uiContext.recomputeSelectionProperties(context)

  return { model, ids, members, context }
}

it('declares parameter-specific UI computations and consumes the supplied computed values', () => {
  const { context, model } = setup([defaultMember])
  const key = inspectorFieldKey('position-0')
  const registration = uiContext.registry.getRegistration(key)
  const reads = vi.spyOn(model.rows, 'get')
  const member = {
    position: [7, 8, 9],

    get geometry() {
      throw new Error('Position does not depend on geometry')
    }
  }

  uiContext.recomputeProperties([key], {
    ...context,
    elements: [member] as never[]
  })
  expect(registration?.triggers).toEqual({
    action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
    key: 'position',
    onSelectionChange: true
  })
  expect(uiContext.get(key)).toBe(7)
  expect(reads).not.toHaveBeenCalled()
})

it('preserves mixed, convergence, selection replacement and empty semantics without App aggregates', () => {
  const { context } = setup([
    { ...defaultMember, position: [1, 0, 0] },
    { ...defaultMember, position: [2, 0, 0] }
  ])
  const key = inspectorFieldKey('position-0')

  expect(uiContext.get(key)).toBe(MIXED_STRING)
  context.elements[1] = { ...defaultMember, position: [1, 0, 0] } as never
  uiContext.recomputeProperties([key], context)
  expect(uiContext.get(key)).toBe(1)
  uiContext.recomputeSelectionProperties({
    selectedIds: new Set(['1']),
    elements: [{ ...defaultMember, position: [9, 0, 0] }] as never[]
  })
  expect(uiContext.get(key)).toBe(9)
  uiContext.recomputeSelectionProperties({
    selectedIds: new Set(),
    elements: []
  })
  expect(uiContext.get(key)).toBe('')
  expect(uiContext.get(ViewKeys.inspectorLayout)).toEqual({
    ids: [],
    dimensions: 'none',
    geometryFields: []
  })
})

it('keeps unmodified field subscribers silent and releases the retired consumer', () => {
  const { context } = setup([defaultMember])
  const x = vi.fn(),
    fill = vi.fn()
  const releaseX = uiContext.onChange(inspectorFieldKey('position-0'), x)
  const releaseFill = uiContext.onChange(inspectorFieldKey('fill-color'), fill)

  x.mockClear()
  fill.mockClear()
  context.elements[0] = { ...defaultMember, position: [3, 0, 0] } as never
  const keys = uiContext.registry.getMatchingProperties({
    action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
    key: 'position'
  } as never)

  uiContext.recomputeProperties(keys, context)
  expect(x).toHaveBeenCalledExactlyOnceWith(3)
  expect(fill).not.toHaveBeenCalled()
  releaseX()
  releaseFill()
  context.elements[0] = { ...defaultMember, position: [4, 0, 0] } as never
  uiContext.recomputeProperties(keys, context)
  expect(x).toHaveBeenCalledTimes(1)
})

it('consumes the group input expanded by UI Context without reading an App model mirror', () => {
  const { model, ids } = setup([
    defaultMember,
    { ...defaultMember, position: [4, 0, 0] }
  ])

  model.hierarchy.rows.set('group', { group: true, members: ids } as never)
  uiContext.recomputeSelectionProperties({
    selectedIds: new Set(['group']),
    elements: ids.map((id) => ({
      ...model.rows.get(id)?.member,
      id
    })) as never[]
  })
  expect(uiContext.get(ViewKeys.selectedIds)).toEqual(['group'])
  expect(uiContext.get(ViewKeys.selectedMembers)).toEqual(ids)
  expect(uiContext.get(inspectorFieldKey('position-0'))).toBe(MIXED_STRING)
})

it('registers UI definitions without subscribing to the App model or constructing a tree mirror', () => {
  const { model } = setup([defaultMember])

  expect(model.listeners).toBeUndefined()
  expect(model.hierarchy.listeners).toBeUndefined()
  expect(uiContext.registry.getRegistration('model.tree')).toBeUndefined()
  expect(
    uiContext.registry.getRegistration('model.inspector-fields')
  ).toBeUndefined()
  expect(
    uiContext.registry.getRegistration(ViewKeys.inspectorFill)?.triggers?.key
  ).toBe('fill')
})

it('measures each selected member once when a group and its child overlap', () => {
  const { model, ids } = setup([
    { ...defaultMember, scale: [2, 2, 2] },
    { ...defaultMember, scale: [2, 2, 2] }
  ])

  model.hierarchy.rows.set('group', { group: true, members: ids } as never)
  vi.mocked(model.readObjectExtents).mockClear()
  uiContext.recomputeSelectionProperties({
    selectedIds: new Set(['group', '0']),
    elements: ids.map((id) => ({
      ...model.rows.get(id)?.member,
      id
    })) as never[]
  })
  expect(uiContext.get(ViewKeys.selectedMembers)).toEqual(ids)
  expect(
    vi.mocked(model.readObjectExtents).mock.calls.map(([id]) => id)
  ).toEqual(ids)
})

it('declares geometry and scale dependencies and never rebuilds UI selection from the App projection', () => {
  const { model, context } = setup([defaultMember])
  const rows = vi.spyOn(model.rows, 'get')
  const hierarchy = vi.spyOn(model.hierarchy.rows, 'get')

  uiContext.recomputeSelectionProperties(context)
  expect(rows).not.toHaveBeenCalled()
  expect(hierarchy).not.toHaveBeenCalled()
  for (const key of [ViewKeys.inspectorLayout, ViewKeys.inspectorExtents]) {
    expect(uiContext.registry.getRegistration(key)?.triggers?.keys).toEqual(
      key === ViewKeys.inspectorLayout
        ? ['geometry', 'scale', 'role']
        : ['geometry', 'scale']
    )
  }
})
