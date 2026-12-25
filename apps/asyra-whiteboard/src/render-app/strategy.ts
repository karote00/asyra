import { retainHead } from './connector-motion'
import type { BoardGeometry } from '../projections/board'
import { renderBorder } from './curved-border'
import { VECTOR_RENDER_STRATEGY } from '@asyra/preset'
import { dottedPoints } from '../domain/outline'
import {
  placedLabel,
  contentLocalBounds,
  type BoardRenderValues
} from '../domain/content-bounds'
import type { Assets } from '../assets/store'
import type { Core } from '@asyra/core'
import { type EngineNeutralRenderStrategy, RenderGraphics } from '@asyra/render'
import { setElementGeometryLocalBounds } from '@asyra/utils'
import { isFillVisible, type BoardValues, type Point } from '../domain/model'

function appendPath(g: RenderGraphics, points: readonly Point[]) {
  const first = points[0]

  if (!first) {
    return
  }

  g.moveTo(first.x, first.y)
  for (let i = 1; i < points.length; i++) {
    const point = points[i]

    if (point) {
      g.lineTo(point.x, point.y)
    }
  }
}

function strokePolyline(
  g: RenderGraphics,
  points: readonly Point[],
  data: BoardValues,
  offset = 0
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
    for (const point of dottedPoints(points, data.borderWidth * 3, offset)) {
      g.circle(point.x, point.y, data.borderWidth / 2).fill({
        color: data.border
      })
    }

    return
  }

  if (data.borderStyle === 'solid') {
    appendPath(g, points)
  } else {
    const dash = data.borderWidth * 4
    const gap = data.borderWidth * 2
    let phase = offset % (dash + gap)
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

  g.stroke({
    color: data.border,
    width: data.borderWidth,
    join: data.kind === 'arrow' ? 'round' : 'miter'
  })
}

type BoardView = Pick<BoardGeometry, 'arrowPresentations'> &
  Partial<Pick<BoardGeometry, 'labelViewport'>>
type Strategy = EngineNeutralRenderStrategy<BoardRenderValues>
type RenderData = Parameters<Strategy>[1]

// Preserve the Preset position batch. Route changes only redraw connector
// content, leaving the live transform owned by the scene tree.
export const createBoardStrategy = (
  assets?: Assets,
  core?: Pick<Core, 'getCanvas'>,
  projection?: BoardView
): EngineNeutralRenderStrategy<BoardRenderValues> => {
  let useMesh: boolean | undefined

  const labels = new WeakMap<RenderGraphics, RenderGraphics>()
  const arrows = new WeakMap<RenderGraphics, RenderData>()

  const draw = (
    g: RenderGraphics,
    data: RenderData,
    routeOnly = false,
    points = data.resolvedPoints ?? data.points
  ) => {
    if (!routeOnly) {
      if (data.kind === 'arrow') {
        arrows.set(g, data)
      }

      if (g.batched !== true) {
        g.batched = true
      }

      if (g.transformGroup !== (data.kind === 'frame')) {
        g.transformGroup = data.kind === 'frame'
      }

      if (g.x !== data.x) {
        g.x = data.x
      }

      if (g.y !== data.y) {
        g.y = data.y
      }

      if (g.rotation !== data.rotation) {
        g.rotation = data.rotation
      }

      if (g.alpha !== data.opacity) {
        g.alpha = data.opacity
      }
    }

    const presentation = projection
      ? projection.arrowPresentations.get(data.id)
      : data.arrowPresentation
    const labelLayout =
      data.kind === 'arrow' ? presentation?.label : placedLabel(data)

    setElementGeometryLocalBounds(
      g as Parameters<typeof setElementGeometryLocalBounds>[0],
      contentLocalBounds(data, labelLayout, points)
    )
    if (!routeOnly) {
      g.hitArea = {
        contains: (x: number, y: number) =>
          x >= 0 && y >= 0 && x <= data.width && y <= data.height
      }
    }

    const retained =
      projection && data.kind === 'arrow' && retainHead(g, data, presentation)

    g.clear()
    if (data.kind === 'draw' || data.kind === 'arrow') {
      if (data.kind === 'draw') {
        strokePolyline(g, points, data)
      } else if (
        presentation &&
        data.borderStyle !== 'none' &&
        data.border !== 'none' &&
        data.borderWidth > 0
      ) {
        const { paths, head } = presentation

        // Independent subpaths preserve label gaps. A single opaque solid
        // stroke also avoids a second geometry pass just for the arrowhead.
        if (data.borderStyle === 'solid' && data.opacity === 1 && head.length) {
          for (const path of paths) {
            appendPath(g, path.points)
          }

          if (!retained) {
            for (const path of head) {
              appendPath(g, path.points)
            }
          }

          g.stroke({
            color: data.border,
            width: data.borderWidth,
            join: 'round'
          })
        } else {
          for (const path of paths) {
            strokePolyline(g, path.points, data, path.offset)
          }

          for (const path of head) {
            strokePolyline(g, path.points, { ...data, borderStyle: 'solid' })
          }
        }
      }
    } else if (data.kind !== 'text' && data.shapeOutline?.length) {
      g.poly(data.shapeOutline, true)

      if (data.kind === 'image' && isFillVisible(data)) {
        if (!assets) {
          throw new Error('Image provider is missing')
        }

        g.fill(assets.get(data.assetId).fill.style)
      } else if (data.kind !== 'image' && isFillVisible(data)) {
        g.fill({ color: data.fill, alpha: data.fillOpacity })
      }

      // A Canvas2D surface has no accelerated material mesh pipe.
      // Inspect the already initialized Core surface once per strategy.
      useMesh ??= !core?.getCanvas()?.getContext('2d')
      if (!renderBorder(g, data, useMesh)) {
        strokePolyline(g, data.shapeOutline, data)
      }
    }

    const viewport = projection?.labelViewport
    const previous = labels.get(g)

    if (previous) {
      previous.destroy()
      labels.delete(g)
    }

    if (!labelLayout?.text || data.editingText) {
      viewport?.bind(data.id)

      return
    }

    const layout = labelLayout

    const drawLabel = (target: RenderGraphics) => {
      target.text(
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

    if (!viewport) {
      drawLabel(g)

      return
    }

    // Keep the label in its original scene slot. Camera changes only affect
    // presentation. The board node and its shape are left untouched.
    viewport.bind(data.id, (visible) => {
      let label = labels.get(g)

      if (!label && visible) {
        label = new RenderGraphics()
        label.eventMode = 'none'
        drawLabel(label)
        g.addChild(label)
        labels.set(g, label)
      }

      if (label && label.visible !== visible) {
        label.visible = visible
      }
    })
  }

  const updateProperty: NonNullable<Strategy['updateProperty']> = (
    g,
    key,
    _before,
    after
  ) => {
    if (key === 'resolvedPoints') {
      const data = arrows.get(g)

      if (data) {
        draw(g, data, true, (after as Point[]) ?? data.points)
      }
    } else if (
      (key === 'x' || key === 'y' || key === 'rotation') &&
      typeof after === 'number' &&
      Number.isFinite(after)
    ) {
      g[key] = after
    }
  }

  return Object.assign((g: RenderGraphics, data: RenderData) => draw(g, data), {
    directPropertyKeys: projection
      ? ['x', 'y', 'rotation', 'resolvedPoints']
      : ['x', 'y', 'rotation'],
    updateProperty,
    directPropertyBatch: VECTOR_RENDER_STRATEGY.directPropertyBatch
  })
}
