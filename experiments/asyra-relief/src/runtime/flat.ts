import core from '@asyra/core'
import {
  createOverlayLayerRegistration,
  type OverlayCanvas
} from '@asyra/render'
import { PixiRenderEngine } from '@asyra/render-engine-pixi'
import type { RenderEngineInitializeOptions } from '@asyra/render-engine'
import { configure } from './surface'

// The basemap is a static raster below the live annotations. RenderOptions
// exposes no alpha setting, so supply it at the engine provider boundary.
class TransparentSurface extends PixiRenderEngine {
  override initialize(options: RenderEngineInitializeOptions) {
    return super.initialize({
      ...options,
      backgroundColor: 0,
      backgroundAlpha: 0
    })
  }
}

export function flatLayer(name: string, draw: (canvas: OverlayCanvas) => void) {
  const invalidate = configure(true)

  core.setRenderEngineProvider(() => new TransparentSurface())
  core.registerRenderLayer(
    createOverlayLayerRegistration({
      name,

      update(canvas) {
        canvas.clear()
        draw(canvas)

        return true
      }
    })
  )

  return invalidate
}
