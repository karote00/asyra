import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { SCENE_TREE_ACTIONS, type SceneTreeChange } from '@asyra/utils'
import { HierarchyProjection } from '../hierarchy.js'
import { MemberKeys } from '../../domain/member.js'

it('retains unaffected hierarchy branches through add, rename, reparent and removal', () => {
  const nodes = new Map([
    [
      'w',
      { name: 'Model', type: 'workspace', parentId: '', children: ['g', 'h'] }
    ],
    [
      'g',
      { name: 'G', type: MemberKeys.group, parentId: 'w', children: ['a'] }
    ],
    [
      'h',
      { name: 'H', type: MemberKeys.group, parentId: 'w', children: ['b'] }
    ],
    [
      'a',
      { name: 'A', type: MemberKeys.component, parentId: 'g', children: [] }
    ],
    [
      'b',
      { name: 'B', type: MemberKeys.component, parentId: 'h', children: [] }
    ]
  ])

  const node = (id: string) => {
    const value = nodes.get(id)

    if (!value) {
      throw new Error('Missing fixture node')
    }

    return value
  }

  const children = vi.fn((id: string) => ({ elementIds: node(id).children }))
  const projection = new HierarchyProjection({
    getCurrentWorkspaceId: () => 'w',

    getElementMetadata: (id: string) => {
      const value = nodes.get(id)

      return value
        ? { ...value, id, childCount: value.children.length }
        : undefined
    },

    getElementChildren: children
  } as unknown as Core)

  projection.reset()
  const notifications = vi.fn()

  projection.listeners.add(notifications)
  const sibling = projection.rows.get('h')

  children.mockClear()
  nodes.set('c', {
    name: 'C',
    type: MemberKeys.component,
    parentId: 'g',
    children: []
  })
  node('g').children.push('c')
  projection.apply([
    { action: SCENE_TREE_ACTIONS.ADD_ELEMENT, data: { id: 'c' } }
  ] as SceneTreeChange[])
  expect(notifications.mock.calls.at(-1)?.[2]).toEqual([])
  expect(children.mock.calls.map(([id]) => id)).toEqual(['g'])
  expect(projection.rows.get('g')?.members).toEqual(['a', 'c'])
  expect(projection.rows.get('h')).toBe(sibling)
  children.mockClear()
  const group = projection.rows.get('g')

  node('c').name = 'Renamed'
  projection.apply([
    {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
      id: 'c',
      changes: [{ key: 'name', before: 'C', after: 'Renamed' }]
    }
  ] as SceneTreeChange[])
  expect(projection.rows.get('c')?.name).toBe('Renamed')
  expect(projection.rows.get('g')).toBe(group)
  expect(children).not.toHaveBeenCalled()
  node('g').children = ['a']
  node('h').children.push('c')
  node('c').parentId = 'h'
  projection.apply([
    {
      action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
      moves: [
        {
          elementId: 'c',
          before: { parentId: 'g', index: 1 },
          after: { parentId: 'h', index: 1 }
        }
      ]
    }
  ] as SceneTreeChange[])
  expect(projection.rows.get('g')?.members).toEqual(['a'])
  expect(projection.rows.get('h')?.members).toEqual(['b', 'c'])
  children.mockClear()
  nodes.delete('c')
  node('h').children = ['b']
  projection.apply([
    { action: SCENE_TREE_ACTIONS.REMOVE_ELEMENT, data: { id: 'c' } }
  ] as SceneTreeChange[])
  expect(projection.rows.has('c')).toBe(false)
  expect(projection.rows.get('w')?.members).toEqual(['a', 'b'])
  expect(children.mock.calls.map(([id]) => id)).toEqual(['h'])
  projection.dispose()
  expect(projection.rows.size).toBe(0)
})
