// @vitest-environment node
import { RenderGraphics, type RenderLayerRegistration } from '@asyra/render'
import {
  SCENE_TREE_ACTIONS,
  setElementGeometryLocalBounds,
  type UpdateElementBatchChange
} from '@asyra/utils'
import { expect, it, vi } from 'vitest'
import { positionBatch } from '../components/position-batch.js'
import { registerSelectionOverlayRenderLayer } from '../render-layers/selection-overlay-render-layer.js'
import { PresetSystemPropertyKeys } from '../system-property-keys.js'

const row = (id: string): UpdateElementBatchChange => ({
  id,
  eventName: 'updateComputedData',
  action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
  changes: [{ owner: 'computed', key: 'x', before: 0, after: 5 }]
})

function setup() {
  const parent = new RenderGraphics()

  parent.label = 'frame'
  const left = parent.addChild(new RenderGraphics())
  const right = parent.addChild(new RenderGraphics())
  const elements = new Map([
    ['a', left],
    ['b', right]
  ])
  let ids = new Set(elements.keys())
  const read = vi.fn((id: string) => elements.get(id))
  const state = new Map<string, string>()
  const strategy = { directPropertyBatch: positionBatch }
  let layer: RenderLayerRegistration

  for (const graphic of elements.values()) {
    setElementGeometryLocalBounds(graphic, { x: 0, y: 0, width: 10, height: 5 })
  }

  right.position.set(30, 0)

  const overlay = registerSelectionOverlayRenderLayer(
    (registration) => {
      layer = registration
    },
    {
      getSelection: () => ({ getSelectedIds: () => ids }),

      render: {
        getElementById: read,

        getViewportScale: () => 1,

        getViewportPosition: () => ({ x: 0, y: 0 }),

        strategies: { get: () => strategy }
      },
      systemContext: { getManagedProperty: (key: string) => state.get(key) },
      sceneTree: {
        getElementById: () => ({
          get: (key: string) => (key === 'type' ? 'shape' : 'frame')
        })
      }
    } as unknown as Parameters<typeof registerSelectionOverlayRenderLayer>[1]
  )

  const draw = () => layer.shouldUpdate?.() && layer.update?.()

  expect(draw()).toBe(true)
  expect(read).toHaveBeenCalledTimes(2)
  expect(overlay.contains({ x: 18, y: 1 })).toBe(true)
  read.mockClear()

  const change = (added: string[], removed: string[]) => {
    const previous = ids

    ids = new Set(
      [...previous].filter((id) => !removed.includes(id)).concat(added)
    )
    overlay.selectionChanged({ previous, current: ids, added, removed })
  }

  return {
    left,
    right,
    parent,
    read,
    draw,
    state,
    overlay,
    strategy,
    elements,
    change
  }
}

it('uses only the admitted selection and common offset, including several samples before a frame', () => {
  const { left, right, read, draw, overlay } = setup()
  const changes = [row('a'), row('b')]
  const batch = { order: {}, keys: ['x'], translation: [5] }

  for (let i = 0; i < 2; i++) {
    left.x += 5
    right.x += 5
    overlay.invalidate(changes, batch)
  }

  expect(draw()).toBe(true)
  expect(overlay.contains({ x: 9, y: 0 })).toBe(false)
  expect(overlay.contains({ x: 50, y: 5 })).toBe(true)
  expect(draw()).toBe(false)
  expect(read).not.toHaveBeenCalled()

  left.x += 5
  overlay.invalidate([row('a'), row('another')], { ...batch, order: {} })
  expect(draw()).toBe(true)
  expect(read).toHaveBeenCalledTimes(2)
  expect(overlay.contains({ x: 11, y: 1 })).toBe(false)
  expect(overlay.contains({ x: 50, y: 1 })).toBe(true)
})

it('remeasures for non-uniform geometry, ancestor transforms and different renderer semantics', () => {
  const { left, right, parent, read, draw, overlay, strategy } = setup()
  const changes = [row('a'), row('b')]
  const batch = { order: {}, keys: ['x'], translation: [5] }

  left.x = 2
  right.x = 35
  overlay.invalidate(changes, { ...batch, translation: undefined })
  expect(draw()).toBe(true)
  expect(overlay.contains({ x: 2, y: 0 })).toBe(true)
  strategy.directPropertyBatch = { ...positionBatch }
  left.x = 1
  overlay.invalidate(changes, batch)
  expect(draw()).toBe(true)
  expect(overlay.contains({ x: 1, y: 0 })).toBe(true)
  strategy.directPropertyBatch = positionBatch

  parent.rotation = Math.PI / 2
  overlay.invalidate([row('frame')])
  expect(draw()).toBe(true)
  left.x += 5
  right.x += 5
  overlay.invalidate(changes, batch)
  expect(draw()).toBe(true)
  expect(read).toHaveBeenCalledTimes(8)
  expect(overlay.contains({ x: -1, y: 48 })).toBe(true)
  expect(overlay.contains({ x: 5, y: 30 })).toBe(false)
})

it('keeps the measured box across hover and suppresses it during path editing', () => {
  const { state, read, draw, overlay } = setup()

  state.set(PresetSystemPropertyKeys.HOVERED_ELEMENT_ID, 'outside')
  expect(draw()).toBe(true)
  expect(read).toHaveBeenCalledExactlyOnceWith('outside')
  state.clear()
  expect(draw()).toBe(true)
  expect(read).toHaveBeenCalledOnce()
  state.set(PresetSystemPropertyKeys.PATH_EDITING_VECTOR_ID, 'a')
  expect(draw()).toBe(true)
  expect(overlay.contains({ x: 10, y: 1 })).toBe(false)
  state.clear()
  expect(draw()).toBe(true)
  expect(overlay.contains({ x: 10, y: 1 })).toBe(true)
})

it('reads only additions and refreshes the outline when an edge leaves', () => {
  const { change, draw, read, elements, parent, overlay } = setup()
  const middle = parent.addChild(new RenderGraphics())

  middle.x = 15
  setElementGeometryLocalBounds(middle, { x: 0, y: 0, width: 1, height: 1 })
  elements.set('middle', middle)
  change(['middle'], [])
  draw()
  expect(read.mock.calls).toEqual([['middle']])
  read.mockClear()
  change([], ['middle'])
  draw()
  expect(read).not.toHaveBeenCalled()
  change(['middle'], ['b'])
  draw()
  expect(overlay.contains({ x: 16, y: 2 })).toBe(true)
  expect(overlay.contains({ x: 17, y: 2 })).toBe(false)
  expect(read).toHaveBeenCalledTimes(2)
})

it('does not reuse a stale edge after batched samples or concurrent geometry edits', () => {
  const { change, draw, read, elements, right, parent, overlay } = setup()
  const far = parent.addChild(new RenderGraphics())

  far.x = 95
  setElementGeometryLocalBounds(far, { x: 0, y: 0, width: 5, height: 5 })
  elements.set('far', far)
  change(['far'], [])
  draw()
  expect(read.mock.calls).toEqual([['far']])
  expect(overlay.contains({ x: 100, y: 1 })).toBe(true)
  change([], ['far'])
  change(['far'], ['b'])
  draw()
  expect(overlay.contains({ x: 100, y: 1 })).toBe(true)
  change(['b'], [])
  right.x = 130
  overlay.invalidate([row('b')])
  draw()
  expect(overlay.contains({ x: 140, y: 1 })).toBe(true)
  expect(overlay.contains({ x: 141, y: 1 })).toBe(false)
})

it('extends the same outline with each addition before the next draw', () => {
  const { elements, parent, change, draw, overlay, read } = setup()

  for (const id of ['c', 'd']) {
    const item = parent.addChild(new RenderGraphics())

    item.x = id === 'c' ? -5 : 50
    setElementGeometryLocalBounds(item, { x: 0, y: 0, width: 10, height: 5 })
    elements.set(id, item)
    change([id], [])
  }

  expect(overlay.contains({ x: 0, y: 0 })).toBe(false)
  expect(draw()).toBe(true)
  expect(read.mock.calls).toEqual([['c'], ['d']])
  expect(overlay.contains({ x: -5, y: 1 })).toBe(true)
  expect(overlay.contains({ x: 60, y: 1 })).toBe(true)
  read.mockClear()
  change([], ['c'])
  change([], ['d'])
  expect(read).not.toHaveBeenCalled()
  expect(draw()).toBe(true)
  expect(read.mock.calls).toEqual([['a'], ['b']])
  expect(overlay.contains({ x: -5, y: 1 })).toBe(false)
  expect(overlay.contains({ x: 60, y: 1 })).toBe(false)
})
