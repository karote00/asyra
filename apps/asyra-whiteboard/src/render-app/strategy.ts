import { dottedPoints } from '../domain/outline'
import type { LabelLayout } from '../domain/text-layout'
import type { Assets } from '../assets/store'
import type { EngineNeutralRenderStrategy, RenderGraphics } from '@asyra/core'
import { setElementGeometryLocalBounds } from '@asyra/utils'
import { isFillVisible, type BoardValues, type Point } from '../domain/model'

const ARROW_LABEL_PADDING = { x: 4, y: 2 }

function strokePolyline(
  g: RenderGraphics,
  points: readonly Point[],
  data: BoardValues
) {
  if (
    points.length < 2 ||
    data.borderStyle === 'none' ||
    data.border === 'none' ||
    data.borderWidth === 0
  ) {
    return
  }

  const firstPoint = points[0]

  if (
    firstPoint &&
    points.every(
      (point) => point.x === firstPoint.x && point.y === firstPoint.y
    )
  ) {
    g.circle(firstPoint.x, firstPoint.y, data.borderWidth / 2).fill({
      color: data.border
    })

    return
  }

  if (data.borderStyle === 'dotted') {
    for (const point of dottedPoints(points, data.borderWidth * 3)) {
      g.circle(point.x, point.y, data.borderWidth / 2).fill({
        color: data.border
      })
    }

    return
  }

  if (data.borderStyle === 'solid') {
    const first = points[0]

    if (!first) {
      return
    }

    g.moveTo(first.x, first.y)
    points.slice(1).forEach((p) => g.lineTo(p.x, p.y))
  } else {
    const dash = data.borderWidth * 4
    const gap = data.borderWidth * 2
    let phase = 0
    let penDown = false

    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i]

      if (!a || !b) {
        continue
      }

      const length = Math.hypot(b.x - a.x, b.y - a.y)
      let position = 0

      while (position < length) {
        const drawing = phase < dash
        const step = Math.min(
          (drawing ? dash : dash + gap) - phase,
          length - position
        )

        if (drawing && step > 0) {
          if (!penDown) {
            g.moveTo(
              a.x + ((b.x - a.x) * position) / length,
              a.y + ((b.y - a.y) * position) / length
            )
          }

          penDown = true
          g.lineTo(
            a.x + ((b.x - a.x) * (position + step)) / length,
            a.y + ((b.y - a.y) * (position + step)) / length
          )
        }

        if (!drawing) {
          penDown = false
        }

        position += step
        phase = (phase + step) % (dash + gap)
      }
    }
  }

  g.stroke({ color: data.border, width: data.borderWidth })
}

export const createBoardStrategy =
  (
    assets?: Assets
  ): EngineNeutralRenderStrategy<
    BoardValues & {
      resolvedPoints?: Point[]
      resolvedMidpoint?: Point
      shapeOutline?: Point[]
      labelLayout?: LabelLayout
    }
  > =>
  (g, data) => {
    g.clear()
    g.transformGroup = data.kind === 'frame'
    g.x = data.x
    g.y = data.y
    g.rotation = data.rotation
    g.alpha = data.opacity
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

    setElementGeometryLocalBounds(
      g as Parameters<typeof setElementGeometryLocalBounds>[0],
      (() => {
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
      })()
    )
    g.hitArea = {
      contains: (x: number, y: number) =>
        x >= 0 && y >= 0 && x <= data.width && y <= data.height
    }
    if (data.kind === 'draw' || data.kind === 'arrow') {
      const points = data.resolvedPoints ?? data.points

      strokePolyline(g, points, data)
      if (
        data.kind === 'arrow' &&
        points.length > 1 &&
        data.borderStyle !== 'none'
      ) {
        const a = points.at(-2),
          b = points.at(-1)

        if (!a || !b) {
          return
        }

        const angle = Math.atan2(b.y - a.y, b.x - a.x)
        const length = Math.max(12, data.borderWidth * 4)

        strokePolyline(
          g,
          [
            {
              x: b.x - length * Math.cos(angle - 0.5),
              y: b.y - length * Math.sin(angle - 0.5)
            },
            b,
            {
              x: b.x - length * Math.cos(angle + 0.5),
              y: b.y - length * Math.sin(angle + 0.5)
            }
          ],
          { ...data, borderStyle: 'solid' }
        )
      }
    } else if (data.kind !== 'text' && data.shapeOutline?.length) {
      const first = data.shapeOutline[0]

      if (first) {
        g.moveTo(first.x, first.y)
        data.shapeOutline
          .slice(1)
          .forEach((point) => g.lineTo(point.x, point.y))
        g.closePath()
      }

      if (data.kind === 'image' && isFillVisible(data)) {
        if (!assets) {
          throw new Error('Image provider is missing')
        }

        g.fill(assets.get(data.assetId).fill.style)
      } else if (data.kind !== 'image' && isFillVisible(data)) {
        g.fill({ color: data.fill, alpha: data.fillOpacity })
      }

      strokePolyline(g, data.shapeOutline, data)
    }

    if (labelLayout?.text) {
      const layout = labelLayout

      if (data.kind === 'arrow') {
        g.rect(
          layout.x - ARROW_LABEL_PADDING.x,
          layout.y - ARROW_LABEL_PADDING.y,
          layout.width + ARROW_LABEL_PADDING.x * 2,
          layout.height + ARROW_LABEL_PADDING.y * 2
        ).fill({ color: '#ffffff' })
      }

      g.text(
        {
          ...layout,
          wordWrap: false,
          fontFamily: 'Arial',
          fontWeight: 'normal',
          fontStyle: 'normal',
          letterSpacing: 0,
          fontSize: data.fontSize,
          align: data.textAlign
        },
        { color: data.textColor }
      )
    }
  }
