// @vitest-environment node
import core from '@asyra/core'
import { RenderGraphics } from '@asyra/render'
import { setElementGeometryLocalBounds } from '@asyra/utils'
import { afterEach, expect, it, vi } from 'vitest'
import { PresetDefaults, PresetProfiles } from '../constants.js'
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
  expect(overlay?.update?.()).toBe(true)
  expect(transform).toHaveBeenCalledTimes(1)
  expect(line).toHaveBeenCalledWith(100, 10)

  right.position.set(120, 30)
  expect(overlay?.update?.()).toBe(true)
  expect(transform).toHaveBeenCalledTimes(2)
  expect(line).toHaveBeenCalledWith(140, 40)

  line.mockClear()
  expect(overlay?.update?.()).toBe(false)
  expect(line).not.toHaveBeenCalled()
})
