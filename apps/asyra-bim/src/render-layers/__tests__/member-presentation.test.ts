import { SpatialFieldKeys } from '@asyra/preset/spatial'
import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { ModelProjection } from '../../derived-state/model.js'
import { defaultMember, MemberKeys } from '../../domain/member.js'
import { createMemberPresentation } from '../member-presentation.js'

it('consumes affected rows only and retains meshes for pose, Fill and visibility changes', () => {
  const members = new Map([
    ['a', defaultMember],
    ['b', defaultMember]
  ])
  const computed = vi.fn((id: string) => members.get(id))
  const model = new ModelProjection({
    getElementData: (id: string) =>
      members.has(id)
        ? { type: MemberKeys.component, name: members.get(id)?.name }
        : undefined,

    getElementComputedData: computed
  } as unknown as Core)
  const invalidate = vi.fn()
  const output = createMemberPresentation(model, invalidate)

  model.refresh(['a', 'b'])
  expect(invalidate).toHaveBeenCalledTimes(1)
  output.registration.update?.()
  const [a, b] = output.registration.layer.children
  const shape = model.rows.get('a')?.shape
  const descriptor =
    a.children[0].getEngineProperties()[SpatialFieldKeys.position]
  const read = vi.spyOn(model.rows, 'get')
  const enumerate = vi.spyOn(model.rows, 'values')
  const sibling = vi.spyOn(b.children[0], 'update')
  const changedMesh = vi.spyOn(a.children[0], 'update')

  members.set('a', { ...defaultMember, position: [2, 3, 4] })
  model.refresh(['a'], new Map([['a', new Set(['position'])]]))
  expect(computed).toHaveBeenLastCalledWith('a', ['position'])
  read.mockClear()
  output.registration.update?.()
  expect(read).toHaveBeenCalledExactlyOnceWith('a')
  expect(enumerate).not.toHaveBeenCalled()
  expect(sibling).not.toHaveBeenCalled()
  expect(output.registration.layer.children).toEqual([a, b])
  expect(
    a.children[0].getEngineProperties()[SpatialFieldKeys.position]
  ).not.toBe(descriptor)
  expect(model.rows.get('a')?.descriptor.position).toEqual([2, 3, 4])
  expect(model.rows.get('a')?.shape).toBe(shape)
  const patch = changedMesh.mock.calls[0][0]

  expect(patch).toEqual({ [SpatialFieldKeys.position]: [2, 3, 4] })
  expect(patch).not.toHaveProperty(SpatialFieldKeys.shape)
  expect(patch).not.toHaveProperty(SpatialFieldKeys.rotation)
  const update = vi.spyOn(a.children[0], 'update')

  members.set('a', {
    ...defaultMember,
    position: [2, 3, 4],
    fill: { ...defaultMember.fill, color: '#123456' }
  })
  model.refresh(['a'], new Map([['a', new Set(['fill'])]]))
  output.registration.update?.()
  expect(model.rows.get('a')?.shape).toBe(shape)
  expect(update).toHaveBeenCalledTimes(1)
  update.mockClear()
  model.hierarchy.rows.set('a', {
    name: 'Member',
    group: false,
    parentId: '',
    depth: 0,
    children: [],
    members: ['a'],
    visible: false
  })
  model.hierarchy.listeners.forEach((listener) => listener(['a'], false, ['a']))
  output.registration.update?.()
  expect(a.visible).toBe(false)
  expect(update).not.toHaveBeenCalled()
  expect(sibling).not.toHaveBeenCalled()

  members.delete('a')
  model.refresh(['a'])
  output.registration.update?.()
  expect(output.registration.layer.children).toEqual([b])
  output.dispose()
  invalidate.mockClear()
  model.refresh(['b'])
  expect(invalidate).not.toHaveBeenCalled()
  expect(model.listeners.size).toBe(0)
  model.dispose()
})

it('preserves position detail through the real spatial strategy without submitting shape or siblings', () => {
  let member = defaultMember
  const model = new ModelProjection({
    getElementData: () => ({ type: MemberKeys.component, name: member.name }),

    getElementComputedData: () => member
  } as unknown as Core)
  const output = createMemberPresentation(model, vi.fn())

  model.refresh(['one', 'two'])
  output.registration.update?.()
  const [one, two] = output.registration.layer.children
  const update = vi.spyOn(one.children[0], 'update')
  const sibling = vi.spyOn(two.children[0], 'update')

  member = { ...member, position: [3, 4, 5] }
  model.refresh(['one'], new Map([['one', new Set(['position'])]]))
  output.registration.update?.()
  expect(update).toHaveBeenCalledExactlyOnceWith({
    [SpatialFieldKeys.position]: [3, 4, 5]
  })
  expect(sibling).not.toHaveBeenCalled()
  output.dispose()
  model.dispose()
})
