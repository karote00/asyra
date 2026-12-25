import type { ComponentDefinition } from '@asyra/core'
import type { EngineNeutralRenderStrategy } from '@asyra/render'
import { PropertyTypes, setElementGeometryLocalBounds } from '@asyra/utils'
import {
  applyRenderableFill,
  DEFAULT_OVAL_FILLS,
  getRenderableFills
} from './fills.js'
import { createEllipseHitArea } from './shape-hit-area.js'
import { DEFAULT_OVAL_STROKES } from './stroke-defaults.js'
import { PRESET_REGISTRATION } from '../registration.js'

export const OVAL_COMPONENT_DEFINITION: ComponentDefinition = {
  type: 'oval',
  idPrefix: 'oval',
  namePrefix: 'Oval',
  registration: PRESET_REGISTRATION,
  properties: [
    {
      name: PropertyTypes.POSITION,
      type: PropertyTypes.POSITION,
      alias: ['x', 'y', 'rotation', 'scaleX', 'scaleY']
    },
    {
      name: PropertyTypes.DIMENSION,
      type: PropertyTypes.DIMENSION,
      alias: ['width', 'height']
    },
    {
      name: 'fills',
      type: PropertyTypes.FILLS,
      defaultValue: DEFAULT_OVAL_FILLS
    },
    {
      name: 'strokes',
      type: PropertyTypes.STROKES,
      defaultValue: DEFAULT_OVAL_STROKES
    }
  ]
}

export const OVAL_RENDER_STRATEGY: EngineNeutralRenderStrategy = (
  graphic,
  data
) => {
  graphic.clear()
  setElementGeometryLocalBounds(
    graphic as Parameters<typeof setElementGeometryLocalBounds>[0],
    {
      x: 0,
      y: 0,
      width: data.width,
      height: data.height
    }
  )
  ;(
    graphic as { hitArea: ReturnType<typeof createEllipseHitArea> | null }
  ).hitArea =
    getRenderableFills(data.fills).length > 0
      ? createEllipseHitArea(data.width, data.height)
      : null

  const replayPath = () => {
    graphic.ellipse(
      data.width / 2,
      data.height / 2,
      data.width / 2,
      data.height / 2
    )
  }

  replayPath()
  applyRenderableFill(graphic, data.fills, { replayPath })

  graphic.x = data.x
  graphic.y = data.y
  graphic.rotation = data.rotation ?? 0
  graphic.scale.set(data.scaleX ?? 1, data.scaleY ?? 1)
  graphic.renderable = true
  graphic.visible = true
}
