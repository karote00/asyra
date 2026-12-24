// @vitest-environment node
import { SCENE_TREE_ACTIONS as Actions } from '@asyra/utils'
import { UIContext } from '@asyra/ui-context'
import { expect, it, vi } from 'vitest'
import { observePlanarSelection } from '../subscriptions/planar-ui-source.js'
import type { PresetDependencies } from '../types.js'

function scene() {
  const tree: Record<
    string,
    { type: string; parentId?: string; children?: string[] }
  > = {
    top: { type: 'frame' },
    left: { type: 'frame', parentId: 'top' },
    right: { type: 'frame', parentId: 'top' },
    a: { type: 'rect', parentId: 'left' },
    b: { type: 'rect', parentId: 'right' },
    c: { type: 'rect', parentId: 'left' }
  }
  const reads: Record<string, number> = {}
  const poses: Record<string, number> = {}
  const rows = Object.fromEntries(
    Object.keys(tree).map((id, i) => [
      id,
      {
        x: i * 10,
        y: -i * 2,
        width: 2,
        height: 4,

        get rotation() {
          poses[id] = (poses[id] ?? 0) + 1

          return 0
        }
      }
    ])
  )
  const uiContext = new UIContext()

  uiContext.registerProperty('elementDataMap', { defaultValue: tree })
  const projection = observePlanarSelection({
    uiContext,
    sceneTree: {
      getElementById(id: string) {
        reads[id] = (reads[id] ?? 0) + 1

        return {
          computed: {
            get: (key: string) => rows[id][key as keyof (typeof rows)[string]]
          }
        }
      }
    }
  } as unknown as PresetDependencies)

  return { projection, tree, rows, reads, poses, uiContext }
}

it('does not resolve or enumerate direct members for an ID-only UI property', () => {
  const { uiContext, projection, reads } = scene()

  uiContext.registerProperty('count', {
    defaultValue: 0,
    triggers: { onSelectionChange: true },

    compute: ({ selectedIds }) => selectedIds.size
  })
  const ids = new Set(['a', 'b', 'c'])
  const iterate = vi.spyOn(ids, Symbol.iterator)

  projection.select(ids)
  expect(uiContext.get('count')).toBe(3)
  expect(reads).toEqual({})
  expect(iterate).not.toHaveBeenCalled()
  projection.dispose()
  expect(ids.size).toBe(3)
})

it('reads group contents by child ID only when dirty, including nested groups', () => {
  const { projection, tree, rows, poses, reads, uiContext } = scene()

  for (const key of ['x', 'y', 'width', 'height']) {
    uiContext.registerProperty(key, {
      aggregate: true,
      triggers: {
        action: Actions.UPDATE_ELEMENT_COMPUTED_DATA,
        key,
        onSelectionChange: true
      },
      defaultValue: 0
    })
  }

  const layout = () => ({
    x: uiContext.get('x'),
    y: uiContext.get('y'),
    width: uiContext.get('width'),
    height: uiContext.get('height')
  })

  tree.top = { type: 'group', children: ['left', 'right'] }
  tree.left = { type: 'group', parentId: 'top', children: ['a', 'c'] }
  tree.right = { type: 'group', parentId: 'top', children: [] }

  const edit = (id: string, after: number) => {
    const before = rows[id].x

    rows[id].x = after
    projection.apply([
      {
        action: Actions.UPDATE_ELEMENT_COMPUTED_DATA,
        eventName: 'computed',
        id,
        owner: 'computed',
        key: 'x',
        before,
        after
      }
    ])
  }

  projection.select(new Set(['top']))
  expect(layout()).toEqual({
    x: 20,
    y: -12,
    width: 42,
    height: 8
  })
  expect(reads).toMatchObject({ a: 1, c: 1 })
  expect(poses).toMatchObject({ a: 1, c: 1 })
  edit('top', 5)
  expect(layout()).toMatchObject({ x: 25, width: 42 })
  expect(reads).toMatchObject({ a: 1, c: 1 })
  expect(poses).toMatchObject({ a: 1, c: 1 })
  edit('c', 75)
  expect(layout()).toMatchObject({ x: 25, width: 67 })
  expect(reads).toMatchObject({ a: 1, c: 1 })
  expect(poses).toMatchObject({ a: 2, c: 2 })
  projection.select(new Set(['right']))
  expect(layout()).toMatchObject({
    x: 20,
    width: 0,
    height: 0
  })
  projection.dispose()
})

it('ends scalar lookup as soon as a mixed value is known', () => {
  const { uiContext, projection, reads } = scene()

  uiContext.registerProperty('x', {
    defaultValue: 0,
    aggregate: true,
    triggers: { onSelectionChange: true }
  })
  projection.select(new Set(['a', 'b', 'c']))
  expect(reads).toEqual({ a: 1, b: 1 })
  projection.dispose()
})

it('resolves each selected component once for aggregates without reading ancestors', () => {
  const { uiContext, projection, reads } = scene()

  for (const key of ['width', 'height', 'x']) {
    uiContext.registerProperty(key, {
      defaultValue: 0,
      aggregate: true,
      triggers: { onSelectionChange: true }
    })
  }

  projection.select(new Set(['a', 'b', 'c']))
  expect(uiContext.get('width')).toBe(2)
  expect(uiContext.get('height')).toBe(4)
  expect(reads).toEqual({ a: 1, b: 1, c: 1 })
  projection.dispose()
})

it('reads the current hierarchy once per binding and follows membership changes', () => {
  const { projection, uiContext, tree, reads } = scene()

  uiContext.registerProperty('width', {
    defaultValue: 0,
    aggregate: true,
    triggers: { onSelectionChange: true }
  })
  const lookup = vi.spyOn(uiContext, 'get')

  projection.select(new Set(['a', 'b', 'c']))
  expect(lookup).toHaveBeenCalledExactlyOnceWith('elementDataMap')
  expect(uiContext.get('width')).toBe(2)
  projection.select(new Set(['c', 'a']))
  expect(reads).toEqual({ a: 2, b: 1, c: 2 })
  projection.select(new Set(['a']))
  uiContext.set('elementDataMap', {
    ...tree,
    a: { type: 'group', children: ['b', 'c'] }
  })
  lookup.mockClear()
  projection.refresh()
  expect(lookup).toHaveBeenCalledExactlyOnceWith('elementDataMap')
  expect(uiContext.get('width')).toBe(12)
  lookup.mockRestore()
  projection.dispose()
})
