import {
  RenderGraphics,
  VECTOR_TOKENS,
  createOverlayLayerRegistration,
  sortVectorItemsById,
  type OverlayCanvas
} from '@asyra/core'
import type {
  RegisterRenderLayer,
  VectorNetwork,
  VectorPointNode,
  VectorSegment
} from '@asyra/core'
import {
  EntityTypes,
  getElementGeometryWorldBounds,
  projectWorkspacePointToViewport,
  transformGeometryPoint,
  type GeometryTransformMatrix,
  type PositionData,
  type Rect
} from '@asyra/utils'
import { SelectionChannels } from '../selection/channels.js'
import type { PresetDependencies } from '../types.js'
import { PresetSystemPropertyKeys } from '../system-property-keys.js'
import { getVectorRenderLocalPoint } from '../components/vector.js'

const SELECTION_OVERLAY_LAYER_NAME = 'selection-overlay-layer'
const SELECTION_STROKE_COLOR = 0x157ae7
export const SELECTION_OVERLAY_STROKE_WIDTH = 2
export const SELECTION_OVERLAY_VECTOR_HOVER_STROKE_WIDTH = 2

type LocalBounds = Rect

interface RenderElementShape {
  readonly __geometryLocalBounds?: LocalBounds | null
  readonly presentationSuppressed?: boolean
  getBounds: () => LocalBounds
  worldTransform: GeometryTransformMatrix
}

interface ElementSelectionReader {
  getSelectedIds: () => Iterable<string>
}

interface VectorComputedData {
  x?: number
  y?: number
  width?: number
  height?: number
  pointCoordinateSpace?: 'workspace'
  points?: Record<string, VectorPointNode>
  segments?: Record<string, VectorSegment>
  networks?: Record<string, VectorNetwork>
}

interface SelectionOverlayRenderLayerDeps extends Pick<
  PresetDependencies,
  'render' | 'sceneTree' | 'systemContext'
> {
  renderSelectionStore: PresetDependencies['renderSelectionStore']
  getSelectionBounds?: () => Rect | null | undefined
  getSelection: (type: string) => ElementSelectionReader | undefined
}

const getElementSelectionIds = (deps: SelectionOverlayRenderLayerDeps) => {
  const selection = deps
    .getSelection(SelectionChannels.ELEMENT)
    ?.getSelectedIds()

  if (selection instanceof Set) {
    return selection.size
      ? selection
      : deps.renderSelectionStore.elementSelection
  }

  const ids = Array.from(selection ?? [])

  return ids.length ? ids : deps.renderSelectionStore.elementSelection
}

export const projectWorkspacePointToOverlayScreen = (
  point: PositionData,
  viewportPosition: PositionData,
  viewportScale: number
): PositionData =>
  projectWorkspacePointToViewport(point, viewportPosition, viewportScale)

const getBoundsCorners = (
  element: RenderElementShape
): [PositionData, PositionData, PositionData, PositionData] => {
  const bounds = getElementGeometryWorldBounds(element)
  const topLeft = { x: bounds.x, y: bounds.y }
  const topRight = { x: bounds.x + bounds.width, y: bounds.y }
  const bottomRight = {
    x: bounds.x + bounds.width,
    y: bounds.y + bounds.height
  }
  const bottomLeft = { x: bounds.x, y: bounds.y + bounds.height }

  return [topLeft, topRight, bottomRight, bottomLeft]
}

const drawOutline = (
  canvas: OverlayCanvas,
  points: [PositionData, PositionData, PositionData, PositionData],
  color: number,
  width: number
) => {
  canvas.line(points[0], points[1], { color, width })
  canvas.line(points[1], points[2], { color, width })
  canvas.line(points[2], points[3], { color, width })
  canvas.line(points[3], points[0], { color, width })
}

const drawElementBoundsOutline = (
  canvas: OverlayCanvas,
  element: RenderElementShape,
  color: number,
  width: number
) => {
  drawOutline(canvas, getBoundsCorners(element), color, width)
}

const drawBoundsOutline = (
  canvas: OverlayCanvas,
  bounds: LocalBounds,
  color: number,
  width: number
) => {
  const topLeft = { x: bounds.x, y: bounds.y }
  const topRight = { x: bounds.x + bounds.width, y: bounds.y }
  const bottomRight = {
    x: bounds.x + bounds.width,
    y: bounds.y + bounds.height
  }
  const bottomLeft = { x: bounds.x, y: bounds.y + bounds.height }

  drawOutline(
    canvas,
    [topLeft, topRight, bottomRight, bottomLeft],
    color,
    width
  )
}

const getElementType = (
  deps: Pick<PresetDependencies, 'sceneTree'>,
  elementId: string
) => deps.sceneTree.getElementById(elementId)?.get('type')

const getGroupBoundsCorners = (
  deps: Pick<PresetDependencies, 'sceneTree'>,
  elementId: string,
  element: RenderElementShape
): [PositionData, PositionData, PositionData, PositionData] | null => {
  const sceneElement = deps.sceneTree.getElementById(elementId)

  if (!sceneElement || sceneElement.get('type') !== EntityTypes.GROUP) {
    return null
  }

  const bounds = element.getBounds()
  const { x, y, width, height } = bounds

  if (
    ![x, y, width, height].every(Number.isFinite) ||
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    width <= 0 ||
    height <= 0
  ) {
    return null
  }

  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height }
  ]
}

const getCornersBounds = (
  corners: [PositionData, PositionData, PositionData, PositionData]
): LocalBounds => {
  const xValues = corners.map((point) => point.x)
  const yValues = corners.map((point) => point.y)
  const minX = Math.min(...xValues)
  const maxX = Math.max(...xValues)
  const minY = Math.min(...yValues)
  const maxY = Math.max(...yValues)

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY
  }
}

type ParentTransforms = Map<
  NonNullable<RenderGraphics['parent']>,
  GeometryTransformMatrix
>

const getElementOverlayWorldBounds = (
  deps: Pick<PresetDependencies, 'sceneTree'>,
  elementId: string,
  element: RenderElementShape,
  parents?: ParentTransforms
): LocalBounds | null => {
  const local = element.__geometryLocalBounds

  // A retained shape already supplies its geometry. Containers can instead
  // depend on the current presentation of their children.
  if (
    (!parents ||
      !local ||
      !(element instanceof RenderGraphics) ||
      element.transformGroup) &&
    getElementType(deps, elementId) === EntityTypes.GROUP
  ) {
    const corners = getGroupBoundsCorners(deps, elementId, element)

    return corners ? getCornersBounds(corners) : null
  }

  if (local && element instanceof RenderGraphics) {
    const parent = parents && element.parent
    let outer = parent ? parents.get(parent) : undefined

    if (parent && !outer) {
      outer = parent.worldTransform
      parents.set(parent, outer)
    }

    const matrix = outer ? element.localTransform : element.worldTransform

    // Opposite corners suffice when both transforms preserve the axes.
    if (
      matrix.b === 0 &&
      matrix.c === 0 &&
      (!outer || (outer.b === 0 && outer.c === 0))
    ) {
      const sx = (outer?.a ?? 1) * matrix.a
      const sy = (outer?.d ?? 1) * matrix.d
      const tx = outer ? outer.a * matrix.tx + outer.tx : matrix.tx
      const ty = outer ? outer.d * matrix.ty + outer.ty : matrix.ty
      const x = sx * local.x + tx
      const y = sy * local.y + ty
      const right = sx * (local.x + local.width) + tx
      const bottom = sy * (local.y + local.height) + ty

      return {
        x: Math.min(x, right),
        y: Math.min(y, bottom),
        width: Math.abs(right - x),
        height: Math.abs(bottom - y)
      }
    }

    return getElementGeometryWorldBounds({
      __geometryLocalBounds: local,

      toGlobal: (point) => {
        const result = transformGeometryPoint(matrix, point)

        return outer ? transformGeometryPoint(outer, result) : result
      }
    })
  }

  return getElementGeometryWorldBounds(element)
}

const drawRectGeometryOutline = (
  canvas: OverlayCanvas,
  matrix: GeometryTransformMatrix,
  width: number,
  height: number
) => {
  const p0 = transformGeometryPoint(matrix, { x: 0, y: 0 })
  const p1 = transformGeometryPoint(matrix, { x: width, y: 0 })
  const p2 = transformGeometryPoint(matrix, { x: width, y: height })
  const p3 = transformGeometryPoint(matrix, { x: 0, y: height })

  drawOutline(
    canvas,
    [p0, p1, p2, p3],
    SELECTION_STROKE_COLOR,
    SELECTION_OVERLAY_STROKE_WIDTH
  )
}

const drawOvalGeometryOutline = (
  canvas: OverlayCanvas,
  matrix: GeometryTransformMatrix,
  width: number,
  height: number
) => {
  const radiusX = width / 2
  const radiusY = height / 2
  const center = { x: radiusX, y: radiusY }
  const segmentCount = 48

  let firstPoint: PositionData | null = null
  let previousPoint: PositionData | null = null

  for (let i = 0; i <= segmentCount; i += 1) {
    const t = (i / segmentCount) * Math.PI * 2
    const localPoint = {
      x: center.x + Math.cos(t) * radiusX,
      y: center.y + Math.sin(t) * radiusY
    }
    const worldPoint = transformGeometryPoint(matrix, localPoint)

    if (!firstPoint) {
      firstPoint = worldPoint
      previousPoint = worldPoint
      continue
    }

    if (previousPoint) {
      canvas.line(previousPoint, worldPoint, {
        width: SELECTION_OVERLAY_STROKE_WIDTH,
        color: SELECTION_STROKE_COLOR
      })
    }

    previousPoint = worldPoint
  }

  if (previousPoint && firstPoint) {
    canvas.line(previousPoint, firstPoint, {
      width: SELECTION_OVERLAY_STROKE_WIDTH,
      color: SELECTION_STROKE_COLOR
    })
  }
}

const drawVectorHoverOutline = (
  canvas: OverlayCanvas,
  deps: Pick<PresetDependencies, 'render' | 'sceneTree'>,
  elementId: string,
  viewportPosition: PositionData,
  viewportScale: number
) => {
  const element = deps.sceneTree.getElementById(elementId)

  if (!element) {
    return false
  }

  const computed = element.getAllComputedData() as VectorComputedData
  const points = computed.points
  const segments = computed.segments
  const networks = computed.networks

  if (
    computed.pointCoordinateSpace !== 'workspace' ||
    !points ||
    !segments ||
    !networks
  ) {
    return false
  }

  const renderElement = deps.render.getElementById(elementId)

  if (!renderElement) {
    return false
  }

  const resolveCurrentWorkspacePoint = (
    point: PositionData
  ): PositionData | null => {
    const localPoint = getVectorRenderLocalPoint(renderElement, point)

    return localPoint
      ? deps.render.elementLocalToWorkspace(elementId, localPoint)
      : null
  }

  const orderedNetworks = sortVectorItemsById(Object.values(networks))

  if (orderedNetworks.length === 0) {
    return false
  }

  let hasDrawn = false

  orderedNetworks.forEach((network) => {
    network.segmentIds.forEach((segmentId) => {
      const segment = segments[segmentId]

      if (!segment) {
        return
      }

      const start = points[segment.startId]
      const end = points[segment.endId]

      if (
        !start ||
        !end ||
        start.kind !== VECTOR_TOKENS.POINT.KIND.ANCHOR ||
        end.kind !== VECTOR_TOKENS.POINT.KIND.ANCHOR
      ) {
        return
      }

      const outControl =
        segment.outControlId &&
        points[segment.outControlId]?.kind === VECTOR_TOKENS.POINT.KIND.CONTROL
          ? points[segment.outControlId]
          : null
      const inControl =
        segment.inControlId &&
        points[segment.inControlId]?.kind === VECTOR_TOKENS.POINT.KIND.CONTROL
          ? points[segment.inControlId]
          : null

      const startWorkspace = resolveCurrentWorkspacePoint(start)
      const endWorkspace = resolveCurrentWorkspacePoint(end)

      if (!startWorkspace || !endWorkspace) {
        return
      }

      const startPoint = projectWorkspacePointToOverlayScreen(
        startWorkspace,
        viewportPosition,
        viewportScale
      )
      const endPoint = projectWorkspacePointToOverlayScreen(
        endWorkspace,
        viewportPosition,
        viewportScale
      )

      if (!outControl && !inControl) {
        canvas.line(startPoint, endPoint, {
          width: SELECTION_OVERLAY_VECTOR_HOVER_STROKE_WIDTH,
          color: SELECTION_STROKE_COLOR
        })
        hasDrawn = true

        return
      }

      const control1Workspace = resolveCurrentWorkspacePoint(
        outControl ?? start
      )
      const control2Workspace = resolveCurrentWorkspacePoint(inControl ?? end)

      if (!control1Workspace || !control2Workspace) {
        return
      }

      const control1 = projectWorkspacePointToOverlayScreen(
        control1Workspace,
        viewportPosition,
        viewportScale
      )
      const control2 = projectWorkspacePointToOverlayScreen(
        control2Workspace,
        viewportPosition,
        viewportScale
      )

      canvas.bezierCurve(startPoint, control1, control2, endPoint, {
        width: SELECTION_OVERLAY_VECTOR_HOVER_STROKE_WIDTH,
        color: SELECTION_STROKE_COLOR
      })
      hasDrawn = true
    })
  })

  return hasDrawn
}

const drawHoverGeometryOutline = (
  canvas: OverlayCanvas,
  deps: Pick<PresetDependencies, 'render' | 'sceneTree'>,
  elementId: string,
  hoveredElement: RenderElementShape
) => {
  const type = getElementType(deps, elementId)

  if (!type) {
    drawElementBoundsOutline(
      canvas,
      hoveredElement,
      SELECTION_STROKE_COLOR,
      SELECTION_OVERLAY_STROKE_WIDTH
    )

    return
  }

  if (type === 'vector') {
    const hasVectorOutline = drawVectorHoverOutline(
      canvas,
      deps,
      elementId,
      deps.render.getViewportPosition(),
      deps.render.getViewportScale()
    )

    if (hasVectorOutline) {
      return
    }
  }

  if (type === EntityTypes.GROUP) {
    const corners = getGroupBoundsCorners(deps, elementId, hoveredElement)

    if (corners) {
      drawOutline(
        canvas,
        corners,
        SELECTION_STROKE_COLOR,
        SELECTION_OVERLAY_STROKE_WIDTH
      )
    }

    return
  }

  const hoveredSceneElement = deps.sceneTree.getElementById(elementId)
  const computed = hoveredSceneElement?.getAllComputedData() as
    VectorComputedData | undefined
  const width = computed?.width
  const height = computed?.height

  if (typeof width === 'number' && typeof height === 'number') {
    if (type === 'oval') {
      drawOvalGeometryOutline(
        canvas,
        hoveredElement.worldTransform,
        width,
        height
      )

      return
    }

    if (type === 'rect') {
      drawRectGeometryOutline(
        canvas,
        hoveredElement.worldTransform,
        width,
        height
      )

      return
    }
  }

  drawElementBoundsOutline(
    canvas,
    hoveredElement,
    SELECTION_STROKE_COLOR,
    SELECTION_OVERLAY_STROKE_WIDTH
  )
}

const drawSelectedGeometryOutline = (
  canvas: OverlayCanvas,
  deps: Pick<PresetDependencies, 'render' | 'sceneTree'>,
  elementId: string,
  element: RenderElementShape
) => {
  const type = getElementType(deps, elementId)

  if (type === EntityTypes.GROUP) {
    const corners = getGroupBoundsCorners(deps, elementId, element)

    if (corners) {
      drawOutline(
        canvas,
        corners,
        SELECTION_STROKE_COLOR,
        SELECTION_OVERLAY_STROKE_WIDTH
      )
    }

    return
  }

  drawElementBoundsOutline(
    canvas,
    element,
    SELECTION_STROKE_COLOR,
    SELECTION_OVERLAY_STROKE_WIDTH
  )
  if (type === 'vector') {
    drawVectorHoverOutline(
      canvas,
      deps,
      elementId,
      deps.render.getViewportPosition(),
      deps.render.getViewportScale()
    )
  }
}

// The standalone Selection default also works without a UI Context projection.
const resolvePresentationSelection = (
  deps: SelectionOverlayRenderLayerDeps,
  ids: Iterable<string>
) => {
  let selectedElementId: string | null = null
  let selectedElement: RenderElementShape | null = null
  let count = 0
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  // Shared only during this union. A later frame can move or replace any ancestor.
  const parents: ParentTransforms = new Map()

  const include = (id: string, element: RenderElementShape | null) => {
    if (!element) {
      return
    }

    const bounds = getElementOverlayWorldBounds(deps, id, element, parents)

    if (bounds) {
      minX = Math.min(minX, bounds.x)
      minY = Math.min(minY, bounds.y)
      maxX = Math.max(maxX, bounds.x + bounds.width)
      maxY = Math.max(maxY, bounds.y + bounds.height)
    }
  }

  for (const id of ids) {
    const element = deps.render.getElementById(id) as RenderElementShape | null

    if (element?.presentationSuppressed) {
      continue
    }

    count++
    if (count === 1) {
      selectedElementId = id
      selectedElement = element
      continue
    }

    // The first visible row needs an exact outline until a second row joins.
    if (selectedElementId) {
      include(selectedElementId, selectedElement)
      selectedElementId = null
      selectedElement = null
    }

    include(id, element)
  }

  const bounds =
    Number.isFinite(minX) && Number.isFinite(minY)
      ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
      : null

  return { selectedElementId, selectedElement, bounds }
}

const emptySelection = {
  selectedElementId: null,
  selectedElement: null,
  bounds: null
}

function resolveSelectedOutline(
  deps: SelectionOverlayRenderLayerDeps,
  ids: Set<string> | string[]
) {
  const count = Array.isArray(ids) ? ids.length : ids.size

  if (!count) {
    return emptySelection
  }

  const shared = deps.getSelectionBounds?.()

  if (shared === undefined) {
    return resolvePresentationSelection(deps, ids)
  }

  if (!shared) {
    return emptySelection
  }

  const single = count === 1 ? ids.values().next().value : undefined

  if (single && deps.render.getElementById(single)?.presentationSuppressed) {
    return emptySelection
  }

  const scale = deps.render.getViewportScale()
  const position = projectWorkspacePointToOverlayScreen(
    shared,
    deps.render.getViewportPosition(),
    scale
  )

  return {
    selectedElementId:
      single && getElementType(deps, single) === 'vector' ? single : null,
    selectedElement: null,
    bounds: {
      ...position,
      width: shared.width * scale,
      height: shared.height * scale
    }
  }
}

function resolveOverlayTargets(
  deps: SelectionOverlayRenderLayerDeps,
  hoveredId: string | null,
  editing: boolean
) {
  const ids = getElementSelectionIds(deps)

  if (
    hoveredId &&
    (Array.isArray(ids) ? ids.includes(hoveredId) : ids.has(hoveredId))
  ) {
    hoveredId = null
  }

  const hoveredElement = hoveredId
    ? (deps.render.getElementById(hoveredId) ?? null)
    : null

  return {
    ...(editing ? emptySelection : resolveSelectedOutline(deps, ids)),
    hoveredElementId: hoveredElement?.presentationSuppressed ? null : hoveredId,
    hoveredElement
  }
}

const appendElementTransformSignature = (
  parts: string[],
  deps: Pick<PresetDependencies, 'sceneTree'>,
  elementId: string,
  element: RenderElementShape | null
) => {
  parts.push(elementId)
  if (!element) {
    parts.push('missing')

    return
  }

  const transform = element.worldTransform
  const bounds = getElementOverlayWorldBounds(deps, elementId, element)

  parts.push(
    String(transform.a),
    String(transform.b),
    String(transform.c),
    String(transform.d),
    String(transform.tx),
    String(transform.ty)
  )
  if (!bounds) {
    parts.push('invalid-bounds')

    return
  }

  parts.push(
    String(bounds.x),
    String(bounds.y),
    String(bounds.width),
    String(bounds.height)
  )
}

const appendVectorComputedSignature = (
  parts: string[],
  deps: Pick<PresetDependencies, 'sceneTree'>,
  elementId: string
) => {
  const sceneElement = deps.sceneTree.getElementById(elementId)

  if (!sceneElement || sceneElement.get('type') !== 'vector') {
    return
  }

  const computed = sceneElement.getAllComputedData() as VectorComputedData

  parts.push(
    computed.pointCoordinateSpace ?? 'missing-workspace',
    String(computed.x ?? ''),
    String(computed.y ?? ''),
    String(computed.width ?? ''),
    String(computed.height ?? '')
  )

  Object.values(computed.points ?? {})
    .sort((a, b) => a.id.localeCompare(b.id))
    .forEach((point) => {
      parts.push(
        point.id,
        point.kind,
        String(point.x),
        String(point.y),
        'anchorType' in point ? String(point.anchorType ?? '') : '',
        'handleMode' in point ? String(point.handleMode ?? '') : '',
        'parentId' in point ? String(point.parentId ?? '') : ''
      )
    })

  Object.values(computed.segments ?? {})
    .sort((a, b) => a.id.localeCompare(b.id))
    .forEach((segment) => {
      parts.push(
        segment.id,
        segment.startId,
        segment.endId,
        segment.outControlId ?? '',
        segment.inControlId ?? ''
      )
    })

  Object.values(computed.networks ?? {})
    .sort((a, b) => a.id.localeCompare(b.id))
    .forEach((network) => {
      parts.push(
        network.id,
        network.closed ? 'closed' : 'open',
        network.pointIds.join(','),
        network.segmentIds.join(',')
      )
    })
}

export const registerSelectionOverlayRenderLayer = (
  registerRenderLayer: RegisterRenderLayer,
  deps: SelectionOverlayRenderLayerDeps
) => {
  let lastDrawSignature = ''
  const layerRegistration = createOverlayLayerRegistration({
    name: SELECTION_OVERLAY_LAYER_NAME,
    zIndex: 8,

    update: (canvas: OverlayCanvas) => {
      const pathEditingVectorId =
        deps.systemContext.getManagedProperty<string | null>(
          PresetSystemPropertyKeys.PATH_EDITING_VECTOR_ID
        ) ?? null

      const {
        selectedElementId,
        selectedElement,
        bounds,
        hoveredElementId,
        hoveredElement
      } = resolveOverlayTargets(
        deps,
        deps.systemContext.getManagedProperty<string | null>(
          PresetSystemPropertyKeys.HOVERED_ELEMENT_ID
        ) ?? null,
        Boolean(pathEditingVectorId)
      )

      // Invalidate the enclosing box from its actual geometry. Point and
      // segment data matter only when an individual outline is painted.
      const drawSignatureParts = [
        pathEditingVectorId ?? '',
        hoveredElementId ?? '',
        selectedElementId ?? ''
      ]

      if (bounds) {
        drawSignatureParts.push(
          'union',
          String(bounds.x),
          String(bounds.y),
          String(bounds.width),
          String(bounds.height)
        )
        if (selectedElementId) {
          appendVectorComputedSignature(
            drawSignatureParts,
            deps,
            selectedElementId
          )
        }
      } else if (!pathEditingVectorId && selectedElementId) {
        appendElementTransformSignature(
          drawSignatureParts,
          deps,
          selectedElementId,
          selectedElement
        )
        appendVectorComputedSignature(
          drawSignatureParts,
          deps,
          selectedElementId
        )
      }

      if (hoveredElementId) {
        appendElementTransformSignature(
          drawSignatureParts,
          deps,
          hoveredElementId,
          hoveredElement
        )
        appendVectorComputedSignature(
          drawSignatureParts,
          deps,
          hoveredElementId
        )
      }

      const drawSignature = drawSignatureParts.join('|')

      if (drawSignature === lastDrawSignature) {
        return false
      }

      lastDrawSignature = drawSignature

      canvas.clear()
      if (selectedElementId && selectedElement) {
        drawSelectedGeometryOutline(
          canvas,
          deps,
          selectedElementId,
          selectedElement
        )
      } else if (bounds) {
        drawBoundsOutline(
          canvas,
          bounds,
          SELECTION_STROKE_COLOR,
          SELECTION_OVERLAY_STROKE_WIDTH
        )
        if (selectedElementId) {
          drawVectorHoverOutline(
            canvas,
            deps,
            selectedElementId,
            deps.render.getViewportPosition(),
            deps.render.getViewportScale()
          )
        }
      }

      if (hoveredElementId && hoveredElement) {
        drawHoverGeometryOutline(canvas, deps, hoveredElementId, hoveredElement)
      }

      return true
    }
  })

  registerRenderLayer(layerRegistration, { override: true })
}
