import type { BoardValues, Point } from './model'
import type { LabelLayout } from './text-layout'

export const ARROW_LABEL_PADDING = { x: 4, y: 2 }

export type BoardRenderValues = BoardValues & {
  resolvedPoints?: Point[]
  resolvedMidpoint?: Point
  shapeOutline?: Point[]
  labelLayout?: LabelLayout
}

export function placedLabel(data: BoardRenderValues) {
  let labelLayout = data.labelLayout

  if (data.kind === 'arrow' && data.resolvedPoints?.length === 0) {
    labelLayout = undefined
  }

  if (data.kind === 'arrow' && labelLayout && data.resolvedMidpoint) {
    labelLayout = {
      ...labelLayout,
      x: data.resolvedMidpoint.x - labelLayout.width / 2,
      y: data.resolvedMidpoint.y - labelLayout.height / 2
    }
  }

  return labelLayout
}

export function contentLocalBounds(
  data: BoardRenderValues,
  labelLayout = placedLabel(data)
) {
  const points = data.resolvedPoints ?? data.points

  if ((data.kind === 'arrow' || data.kind === 'draw') && points.length) {
    const bounds = points.reduce(
      (box, p) => ({
        minX: Math.min(box.minX, p.x),
        minY: Math.min(box.minY, p.y),
        maxX: Math.max(box.maxX, p.x),
        maxY: Math.max(box.maxY, p.y)
      }),
      { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
    )

    if (labelLayout?.text) {
      const padding =
        data.kind === 'arrow' ? ARROW_LABEL_PADDING : { x: 0, y: 0 }

      bounds.minX = Math.min(bounds.minX, labelLayout.x - padding.x)
      bounds.minY = Math.min(bounds.minY, labelLayout.y - padding.y)
      bounds.maxX = Math.max(
        bounds.maxX,
        labelLayout.x + labelLayout.width + padding.x
      )
      bounds.maxY = Math.max(
        bounds.maxY,
        labelLayout.y + labelLayout.height + padding.y
      )
    }

    const margin = Math.max(12, data.borderWidth * 4)

    return {
      x: bounds.minX - margin,
      y: bounds.minY - margin,
      width: bounds.maxX - bounds.minX + margin * 2,
      height: bounds.maxY - bounds.minY + margin * 2
    }
  }

  return { x: 0, y: 0, width: data.width, height: data.height }
}
