import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { ModelProjection } from '../model.js'
import { ModelUIProjection, type InspectorValue, type TreeView } from '../ui.js'
import { defaultMember, type Member } from '../../domain/member.js'
import { ViewKeys } from '../../init/view-keys.js'

const setup = () => {
  const values = new Map<string, unknown>([[ViewKeys.selectedMembers, []]])
  const listeners = new Map<string, Set<(value: unknown) => void>>()
  const core = {
    defineUIProperty: (key: string, config: { defaultValue: unknown }) =>
      values.set(key, config.defaultValue),

    getUIProperty: (key: string) => values.get(key),

    setUIProperty: (key: string, value: unknown) => {
      values.set(key, value)
      listeners.get(key)?.forEach((receive) => receive(value))
    },

    onUIPropertyChange: (key: string, receive: (value: unknown) => void) => {
      const group = listeners.get(key) ?? new Set()

      group.add(receive)
      listeners.set(key, group)
      receive(values.get(key))

      return () => group.delete(receive)
    }
  } as unknown as Core
  const model = new ModelProjection(core)
  const members = new Map<string, Member>()

  model.read = (id) => members.get(id)
  const ui = new ModelUIProjection(core, model)

  return { core, model, members, ui, values, listeners }
}

it.each([40, 160])(
  'updates one selected contribution without rescanning %i members or unrelated fields',
  (count) => {
    const { core, model, members, ui, values } = setup()

    for (let i = 0; i < count; i++) {
      members.set(String(i), defaultMember)
    }

    model.refresh(members.keys())
    core.setUIProperty(ViewKeys.selectedMembers, [...members.keys()])
    const x = vi.fn((m: Member) => String(m.position[0]))
    const fill = vi.fn((m: Member) => m.fill.color)
    const receiveX = vi.fn(),
      receiveFill = vi.fn()
    const releases = [
      ui.observeField('x', new Set(['position']), x, receiveX),
      ui.observeField('fill', new Set(['fill']), fill, receiveFill)
    ]

    expect(x).toHaveBeenCalledTimes(count)
    expect(fill).toHaveBeenCalledTimes(count)
    x.mockClear()
    fill.mockClear()
    receiveX.mockClear()
    receiveFill.mockClear()
    const get = vi.spyOn(model.rows, 'get')

    const apply = (member: Member) => {
      members.set('0', member)
      model.refresh(
        ['0'],
        new Map([['0', new Set<keyof Member>(['position'])]])
      )
    }

    apply({ ...defaultMember, position: [4, 0, 0] })
    expect(get.mock.calls.length).toBeLessThan(8)
    expect(x).toHaveBeenCalledTimes(1)
    expect(fill).not.toHaveBeenCalled()
    expect(receiveFill).not.toHaveBeenCalled()
    expect(receiveX).toHaveBeenLastCalledWith({ value: '', mixed: true })
    apply(defaultMember)
    expect(receiveX).toHaveBeenLastCalledWith({ value: '0', mixed: false })
    expect(fill).not.toHaveBeenCalled()
    core.setUIProperty(ViewKeys.selectedMembers, ['0'])
    expect(
      (values.get(ViewKeys.inspectorFields) as Record<string, InspectorValue>).x
    ).toEqual({ value: '0', mixed: false })
    releases.forEach((release) => release())
    expect(values.get(ViewKeys.inspectorFields)).toEqual({})
    const reads = x.mock.calls.length

    ui.dispose()
    apply({ ...defaultMember, position: [8, 0, 0] })
    expect(x).toHaveBeenCalledTimes(reads)
    expect(model.listeners.size).toBe(0)
    expect(model.hierarchy.listeners.size).toBe(0)
    model.dispose()
  }
)

it('publishes only affected tree rows and lock state while retaining unrelated row identity', () => {
  const { core, model, members, ui, values } = setup()

  for (const id of ['a', 'b']) {
    members.set(id, defaultMember)
    model.hierarchy.rows.set(id, {
      name: id,
      parentId: '',
      depth: 0,
      group: false,
      children: [],
      members: [id]
    })
  }

  model.refresh(['a', 'b'])

  const tree = () => values.get(ViewKeys.tree) as TreeView

  const before = tree(),
    sibling = before.rows.get('b')

  core.setUIProperty(ViewKeys.selectedMembers, ['a'])
  const a = model.hierarchy.rows.get('a')

  if (!a) {
    throw new Error('Missing row')
  }

  model.hierarchy.rows.set('a', { ...a, name: 'Renamed', lock: true })
  model.hierarchy.listeners.forEach((listener) => listener(['a'], false, ['a']))
  expect(tree().changed.map(({ id }) => id)).toEqual(['a'])
  expect(tree().rows.get('b')).toBe(sibling)
  expect(tree().rows.get('a')?.name).toBe('Renamed')
  expect(values.get(ViewKeys.inspectorLocked)).toBe(true)
  members.set('a', { ...defaultMember, position: [1, 2, 3] })
  const treeAfterRename = tree()

  model.refresh(['a'], new Map([['a', new Set<keyof Member>(['position'])]]))
  expect(tree()).toBe(treeAfterRename)
  model.hierarchy.rows.delete('a')
  model.hierarchy.listeners.forEach((listener) => listener(['a'], true))
  members.delete('a')
  model.refresh(['a'])
  expect(tree().rows.has('a')).toBe(false)
  expect(ui.first).toBeUndefined()
  ui.dispose()
  model.dispose()
})

it('replaces the tree projection on document reload without retaining retired rows', () => {
  const { core, model, members, ui, values } = setup()
  let id = 'a'

  core.getCurrentWorkspaceId = () => 'workspace'
  core.getElementMetadata = (key: string) =>
    ({
      id: key,
      name: key,
      type: key === 'workspace' ? 'workspace' : 'model-member',
      parentId: key === 'workspace' ? '' : 'workspace',
      childCount: key === 'workspace' ? 1 : 0
    }) as ReturnType<Core['getElementMetadata']>
  core.getElementChildren = () =>
    ({ elementIds: [id] }) as ReturnType<Core['getElementChildren']>
  members.set(id, defaultMember)
  model.refresh()
  expect((values.get(ViewKeys.tree) as TreeView).rows.has('a')).toBe(true)
  members.clear()
  id = 'b'
  members.set(id, defaultMember)
  model.refresh()
  const tree = values.get(ViewKeys.tree) as TreeView

  expect(tree.rows.has('a')).toBe(false)
  expect(tree.roots).toEqual(['b'])
  expect(tree.rows.has('b')).toBe(true)
  ui.dispose()
  model.dispose()
})
