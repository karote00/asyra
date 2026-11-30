import { createRenderResourceStyle } from '../types/render-object.js'
import type { RenderFillStyle } from './gradient-fill.js'

/** The caller owns the decoded source; dispose the fill before releasing it. */
export function createRenderImageFillStyle(
  source: HTMLCanvasElement | OffscreenCanvas,
  width: number,
  height: number
): { style: RenderFillStyle; dispose: () => void } {
  if (
    !source ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1
  ) {
    throw new Error(
      'Image fill requires a decoded source with positive dimensions'
    )
  }

  const resource = createRenderResourceStyle({
    kind: 'raster-pattern',
    data: {
      source,
      width,
      height,
      repeat: 'no-repeat',
      scale: { x: 1 / width, y: 1 / height }
    }
  })

  return { style: { fill: resource.style }, dispose: resource.dispose }
}
