// @vitest-environment node
import core from '@asyra/core'
import { RenderGraphics } from '@asyra/render'
import {
  SCENE_TREE_ACTIONS,
  setElementGeometryLocalBounds,
  type UpdateElementBatchChange
} from '@asyra/utils'
import { afterEach, expect, it, vi } from 'vitest'
import { PresetDefaults, PresetProfiles } from '../constants.js'
import {
  invalidateSelectionOverlay,
  isPointInSelectionOverlay
} from '../render-layers/selection-overlay.js'
import { applyPreset } from '../preset.js'

afterEach(() => {
  vi.restoreAllMocks()
})

it('measures a multi-selection only when the installed overlay draws the current geometry', () => {
  const layers = vi.spyOn(core, 'registerRenderLayer')

  applyPreset(core, {
    profile: PresetProfiles['2D'],
    defaults: [PresetDefaults.UI_CONTEXT]
  })

  const overlay = layers.mock.calls.find(
    ([entry]) => entry.name === 'selection-overlay-layer'
  )?.[0]
  const { render } = core.getPresetDependencies()
  const left = new RenderGraphics()
  const right = new RenderGraphics()

  for (const element of [left, right]) {
    setElementGeometryLocalBounds(
      element as Parameters<typeof setElementGeometryLocalBounds>[0],
      { x: 0, y: 0, width: 20, height: 10 }
    )
  }

  right.position.set(80, 0)
  const elements = new Map([
    ['left', left],
    ['right', right]
  ])
  const transform = vi.spyOn(right, 'worldTransform', 'get')
  const line = vi.spyOn(RenderGraphics.prototype, 'lineTo')

  vi.spyOn(render, 'getElementById').mockImplementation((id) =>
    elements.get(id)
  )

  core.runTransaction(() => core.selectElements(['left', 'right']))
  expect(transform).not.toHaveBeenCalled()
  expect(overlay?.shouldUpdate?.()).toBe(true)
  expect(overlay?.update?.()).toBe(true)
  expect(transform).toHaveBeenCalledTimes(1)
  expect(line).toHaveBeenCalledWith(100, 10)

  expect(overlay?.shouldUpdate?.()).toBe(false)
  expect(overlay?.shouldUpdate?.()).toBe(false)
  expect(transform).toHaveBeenCalledTimes(1)

  expect(isPointInSelectionOverlay(core, { x: 100, y: 10 })).toBe(true)
  expect(isPointInSelectionOverlay(core, { x: 100.01, y: 10 })).toBe(false)

  const update = (id: string): UpdateElementBatchChange => ({
    eventName: 'updateComputedData',
    id,
    action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
    changes: [{ key: 'x', before: 80, after: 120, owner: 'computed' as const }]
  })

  invalidateSelectionOverlay(core, [update('unselected')])
  expect(overlay?.shouldUpdate?.()).toBe(false)
  right.position.set(120, 30)
  invalidateSelectionOverlay(core, [update('right')])
  expect(isPointInSelectionOverlay(core, { x: 20, y: 5 })).toBe(false)
  expect(overlay?.shouldUpdate?.()).toBe(true)
  expect(overlay?.update?.()).toBe(true)
  expect(transform).toHaveBeenCalledTimes(2)
  expect(line).toHaveBeenCalledWith(140, 40)

  line.mockClear()
  expect(overlay?.update?.()).toBe(false)
  expect(line).not.toHaveBeenCalled()
  const reads = transform.mock.calls.length

  vi.spyOn(render, 'getViewportPosition').mockReturnValue({ x: 50, y: 20 })
  vi.spyOn(render, 'getViewportScale').mockReturnValue(2)
  expect(overlay?.shouldUpdate?.()).toBe(true)
  expect(overlay?.update?.()).toBe(true)
  expect(transform).toHaveBeenCalledTimes(reads)
  expect(line).toHaveBeenCalledWith(330, 100)
  expect(isPointInSelectionOverlay(core, { x: 5, y: 5 })).toBe(false)
  expect(isPointInSelectionOverlay(core, { x: 330, y: 100 })).toBe(true)

  core.runTransaction(() => core.selectElements(['left', 'other']))
  expect(isPointInSelectionOverlay(core, { x: 330, y: 100 })).toBe(false)
  expect(overlay?.shouldUpdate?.()).toBe(true)
  overlay?.update?.()
  expect(isPointInSelectionOverlay(core, { x: 330, y: 100 })).toBe(false)
  core.runTransaction(() => core.selectElements([]))
  expect(overlay?.shouldUpdate?.()).toBe(true)
  overlay?.update?.()
  expect(isPointInSelectionOverlay(core, { x: 0, y: 0 })).toBe(false)
})
