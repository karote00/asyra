import { subtreeIds } from './transforms'
import {
  calculateZoomFit,
  DEFAULT_CANVAS_PADDING,
  rectToBounds,
  type Bounds,
  type Rect
} from '@asyra/utils'
import { PresetSystemPropertyKeys } from '@asyra/preset'
import {
  contentLocalBounds,
  type BoardRenderValues
} from '../domain/content-bounds'
import { worldBounds } from '../domain/bounds'
import { transformPoint } from '../domain/geometry'
import type { createSession } from '../init/session'

import { MAX_ZOOM } from '../config/navigation'

export function zoomFit(
  session: ReturnType<typeof createSession>,
  viewport: Rect | null,
  selected?: readonly string[]
) {
  if (
    !viewport ||
    viewport.width <= DEFAULT_CANVAS_PADDING * 2 ||
    viewport.height <= DEFAULT_CANVAS_PADDING * 2
  ) {
    return
  }

  const bounds = selected
    ? measureContent(session, selected)
    : session.projection.fitBounds(() => measureContent(session))

  if (!bounds) {
    return
  }

  const fitted = calculateZoomFit({
    elementsBounds: bounds,
    viewportBounds: rectToBounds(viewport)
  })
  const scale = Math.min(MAX_ZOOM, fitted.scale)
  const position =
    scale === fitted.scale
      ? fitted.position
      : {
          x:
            viewport.x +
            viewport.width / 2 -
            ((bounds.minX + bounds.maxX) / 2) * scale,
          y:
            viewport.y +
            viewport.height / 2 -
            ((bounds.minY + bounds.maxY) / 2) * scale
        }

  session.core.setSystemProperty(PresetSystemPropertyKeys.ZOOM, scale)
  session.core.setSystemProperty(
    PresetSystemPropertyKeys.VIEWPORT_POSITION,
    position
  )
}

function measureContent(
  session: ReturnType<typeof createSession>,
  selected?: readonly string[]
) {
  const ids = selected ? subtreeIds(session.core, selected) : undefined
  const nodes = ids
    ? [...ids].flatMap((id) => {
        const node = session.projection.worldNodes.get(id)

        return node ? [node] : []
      })
    : session.projection.worldNodes.values()
  let bounds: Bounds | undefined

  // Fit is an explicit command: consume completed projection data once, without
  // rebuilding the document, routes or text layout on camera changes.
  for (const node of nodes) {
    if (node.kind === 'group') {
      continue
    }

    const prepared =
      node.kind === 'arrow'
        ? session.core.getElementComputedData(node.id, ['resolvedPoints'])
        : undefined
    const data: BoardRenderValues = {
      ...node,
      resolvedPoints:
        prepared?.resolvedPoints as BoardRenderValues['resolvedPoints'],
      arrowPresentation: session.projection.arrowPresentations.get(node.id),
      labelLayout: session.projection.getTextLayout(node.id)
    }

    if (node.kind === 'arrow' && data.resolvedPoints?.length === 0) {
      continue
    }

    const local = contentLocalBounds(data)
    const origin = transformPoint(node, local)
    const box = worldBounds({
      ...origin,
      width: local.width,
      height: local.height,
      rotation: node.rotation
    })
    const stroke =
      node.border === 'none' || node.borderStyle === 'none'
        ? 0
        : node.borderWidth / 2
    const next = {
      minX: box.x - stroke,
      minY: box.y - stroke,
      maxX: box.x + box.width + stroke,
      maxY: box.y + box.height + stroke
    }

    bounds = bounds
      ? {
          minX: Math.min(bounds.minX, next.minX),
          minY: Math.min(bounds.minY, next.minY),
          maxX: Math.max(bounds.maxX, next.maxX),
          maxY: Math.max(bounds.maxY, next.maxY)
        }
      : next
  }

  return bounds
}
