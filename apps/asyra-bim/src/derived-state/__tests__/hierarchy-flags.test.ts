import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { SCENE_TREE_ACTIONS, type SceneTreeChange } from '@asyra/utils'
import { HierarchyProjection } from '../hierarchy.js'
import { MemberKeys } from '../../domain/member.js'

interface Node {
  name: string
  type: string
  parentId: string
  children: string[]
  lock?: boolean
  visible?: boolean
}

const fixture = () => {
  const nodes = new Map<string, Node>()

  const node = (id: string): Node => {
    const value = nodes.get(id)

    if (!value) {
      throw new Error(`Missing fixture node ${id}`)
    }

    return value
  }

  const add = (id: string, parentId: string, group = false) => {
    const node: Node = {
      name: id,
      type: group ? MemberKeys.group : MemberKeys.component,
      parentId,
      children: []
    }

    nodes.set(id, node)
    nodes.get(parentId)?.children.push(id)

    return node
  }

  add('workspace', '', true)
  add('left', 'workspace', true)
  add('right', 'workspace', true)
  add('nested', 'left', true)
  add('unrelated', 'right')
  const ids = Array.from({ length: 128 }, (_, index) => `member-${index}`)

  ids.forEach((id) => add(id, 'nested'))
  const metadata = vi.fn((id: string) => {
    const node = nodes.get(id)

    return node && { ...node, id, childCount: node.children.length }
  })
  const projection = new HierarchyProjection({
    getCurrentWorkspaceId: () => 'workspace',

    getElementMetadata: metadata,

    getElementChildren: (id: string) => ({
      elementIds: nodes.get(id)?.children
    })
  } as unknown as Core)

  projection.reset()

  const flag = (id: string, key: 'lock' | 'visible', after: boolean) => {
    const value = node(id)
    const before = value[key]

    value[key] = after

    return {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
      id,
      changes: [{ key, before, after }]
    } as SceneTreeChange
  }

  return { nodes, node, add, ids, metadata, projection, flag }
}

it('answers repeated inherited flag queries without rereading unchanged ancestors', () => {
  const { projection, ids, metadata } = fixture()
  let reads = 0

  for (const row of projection.rows.values()) {
    for (const key of ['lock', 'visible'] as const) {
      const value = row[key]

      Object.defineProperty(row, key, {
        configurable: true,
        enumerable: true,

        get: () => {
          reads++

          return value
        }
      })
    }
  }

  metadata.mockClear()
  for (let sample = 0; sample < 4; sample++) {
    for (const id of ids) {
      expect(projection.isLocked(id)).toBe(false)
      expect(projection.isVisible(id)).toBe(true)
    }
  }

  expect(reads).toBe(0)
  expect(metadata).not.toHaveBeenCalled()
  projection.dispose()
})

it.each([false, true])(
  'updates affected inherited flags in either delivery order (%s)',
  (childFirst) => {
    const { projection, flag, ids } = fixture()
    const unrelated = projection.rows.get('unrelated')

    if (!unrelated) {
      throw new Error('Missing unrelated fixture row')
    }

    let unrelatedReads = 0

    Object.defineProperty(unrelated, 'lock', {
      configurable: true,
      enumerable: true,

      get: () => {
        unrelatedReads++

        return false
      }
    })
    const changes = [flag('left', 'lock', true), flag('nested', 'lock', false)]

    projection.apply(childFirst ? changes.reverse() : changes)
    ids.forEach((id) => expect(projection.isLocked(id)).toBe(true))
    projection.apply([flag('left', 'lock', false), flag(ids[0], 'lock', true)])
    expect(projection.isLocked(ids[0])).toBe(true)
    expect(projection.isLocked(ids[1])).toBe(false)
    projection.apply([
      flag('left', 'visible', false),
      flag('nested', 'visible', true)
    ])
    ids.forEach((id) => expect(projection.isVisible(id)).toBe(false))
    projection.apply([
      flag('left', 'visible', true),
      flag(ids[0], 'visible', false)
    ])
    expect(projection.isVisible(ids[0])).toBe(false)
    expect(projection.isVisible(ids[1])).toBe(true)
    expect(projection.rows.get('unrelated')).toBe(unrelated)
    expect(unrelatedReads).toBe(0)
    projection.dispose()
  }
)

it('retires and derives inherited flags through reparenting, reuse, reset and disposal', () => {
  const { projection, nodes, node, flag, ids, add } = fixture()

  projection.apply([flag('left', 'lock', true), flag('left', 'visible', false)])
  node('left').children = []
  node('right').children.push('nested')
  node('nested').parentId = 'right'
  projection.apply([
    {
      action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
      moves: [
        {
          elementId: 'nested',
          before: { parentId: 'left', index: 0 },
          after: { parentId: 'right', index: 1 }
        }
      ]
    }
  ] as SceneTreeChange[])
  ids.forEach((id) => {
    expect(projection.isLocked(id)).toBe(false)
    expect(projection.isVisible(id)).toBe(true)
  })
  add('new', 'left')
  projection.apply([
    { action: SCENE_TREE_ACTIONS.ADD_ELEMENT, data: { id: 'new' } }
  ] as SceneTreeChange[])
  expect(projection.isLocked('new')).toBe(true)
  expect(projection.isVisible('new')).toBe(false)
  nodes.delete('new')
  node('left').children = []
  projection.apply([
    { action: SCENE_TREE_ACTIONS.REMOVE_ELEMENT, data: { id: 'new' } }
  ] as SceneTreeChange[])
  expect(projection.isLocked('new')).toBe(false)
  expect(projection.isVisible('new')).toBe(true)
  add('new', 'right')
  projection.apply([
    { action: SCENE_TREE_ACTIONS.ADD_ELEMENT, data: { id: 'new' } }
  ] as SceneTreeChange[])
  expect(projection.isLocked('new')).toBe(false)
  expect(projection.isVisible('new')).toBe(true)
  node('right').lock = true
  node('right').visible = false
  projection.reset()
  expect(projection.isLocked('new')).toBe(true)
  expect(projection.isVisible('new')).toBe(false)
  projection.dispose()
  expect(projection.isLocked('new')).toBe(false)
  expect(projection.isVisible('new')).toBe(true)
})
