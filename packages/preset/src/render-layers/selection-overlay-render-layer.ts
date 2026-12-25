import {
  createOverlayLayerRegistration,
  type OverlayCanvas
} from '@asyra/render'
import { VECTOR_TOKENS, sortVectorItemsById } from '@asyra/core'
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
  type Rect,
  type SceneTreeChange
} from '@asyra/utils'
import {
  getElementType,
  groupBounds,
  extendSelection,
  measureSelection,
  type RenderElementShape
} from './selection-overlay-geometry.js'
import { positionBatch } from '../components/position-batch.js'
import type { SelectionOverlay, SelectionBatch } from './selection-overlay.js'
import { SelectionChannels } from '../selection/channels.js'
import type { PresetDependencies } from '../types.js'
import { PresetSystemPropertyKeys } from '../system-property-keys.js'
import { getVectorRenderLocalPoint } from '../components/vector.js'

const SELECTION_OVERLAY_LAYER_NAME = 'selection-overlay-layer'
const SELECTION_STROKE_COLOR = 0x157ae7
export const SELECTION_OVERLAY_STROKE_WIDTH = 2
export const SELECTION_OVERLAY_VECTOR_HOVER_STROKE_WIDTH = 2

interface ElementSelectionReader {
  getSelectedIds: (view?: 'snapshot') => Iterable<string>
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
  getSelection: (type: string) => ElementSelectionReader | undefined
}

const getElementSelectionIds = (
  deps: SelectionOverlayRenderLayerDeps
): ReadonlySet<string> => {
  const selection = deps
    .getSelection(SelectionChannels.ELEMENT)
    ?.getSelectedIds('snapshot')

  if (!selection) {
    return deps.renderSelectionStore.elementSelection
  }

  return 'has' in selection && 'size' in selection
    ? (selection as ReadonlySet<string>)
    : new Set(selection)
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
  bounds: Rect,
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
    const bounds = groupBounds(hoveredElement)

    if (bounds) {
      drawBoundsOutline(
        canvas,
        bounds,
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

const readFrame = (deps: SelectionOverlayRenderLayerDeps) => {
  const ids = getElementSelectionIds(deps)
  const editing =
    deps.systemContext.getManagedProperty<string | null>(
      PresetSystemPropertyKeys.PATH_EDITING_VECTOR_ID
    ) ?? null
  const id =
    deps.systemContext.getManagedProperty<string | null>(
      PresetSystemPropertyKeys.HOVERED_ELEMENT_ID
    ) ?? null
  const { x, y } = deps.render.getViewportPosition()

  return {
    ids,
    count: ids.size,
    editing,
    hover: id && !ids.has(id) ? id : null,
    x,
    y,
    scale: deps.render.getViewportScale()
  }
}

type Frame = ReturnType<typeof readFrame>

const projectBox = (bounds: Rect, source: Frame, target: Frame) => {
  const ratio = target.scale / source.scale

  return {
    x: target.x + (bounds.x - source.x) * ratio,
    y: target.y + (bounds.y - source.y) * ratio,
    width: bounds.width * ratio,
    height: bounds.height * ratio
  }
}

export const registerSelectionOverlayRenderLayer = (
  registerRenderLayer: RegisterRenderLayer,
  deps: SelectionOverlayRenderLayerDeps
): SelectionOverlay => {
  let dirty = true
  let last: Frame | undefined
  let pending: Frame | undefined
  let measured: Frame | undefined
  let geometry: ReturnType<typeof measureSelection> | undefined
  let order: object | undefined
  let moved = false
  let hoverDirty = false
  let painted: Rect | null = null

  const translate = (
    changes: readonly SceneTreeChange[],
    batch: SelectionBatch
  ) => {
    if (
      !measured ||
      !geometry?.canTranslate ||
      !geometry.bounds ||
      !batch.translation ||
      changes.length !== measured.count ||
      !batch.keys.every((key) => positionBatch.keys.includes(key))
    ) {
      return false
    }

    const head = changes[0]
    const type = 'id' in head && getElementType(deps, head.id)

    // The Render store has already admitted one strategy and distinct members.
    if (
      !type ||
      deps.render.strategies.get(type)?.directPropertyBatch !== positionBatch
    ) {
      return false
    }

    if (order !== batch.order) {
      const { ids } = measured

      for (const change of changes) {
        if (!('id' in change) || !ids.has(change.id)) {
          return false
        }
      }

      order = batch.order
    }

    const { bounds } = geometry

    for (let i = 0; i < batch.keys.length; i++) {
      const key = batch.keys[i]

      if (key === 'x' || key === 'y') {
        bounds[key] += batch.translation[i] * measured.scale
      }
    }

    moved = true

    return true
  }

  const affectsSelection = (change: SceneTreeChange) => {
    if (!('id' in change) || !measured) {
      return true
    }

    if (measured.ids.has(change.id) || geometry?.ancestors.has(change.id)) {
      return true
    }

    if (!geometry?.dependsOnChildren) {
      return false
    }

    let parent: unknown = deps.sceneTree
      .getElementById(change.id)
      ?.get('parentId')

    while (typeof parent === 'string') {
      if (measured.ids.has(parent)) {
        return true
      }

      parent = deps.sceneTree.getElementById(parent)?.get('parentId')
    }

    return false
  }

  const layerRegistration = createOverlayLayerRegistration({
    name: SELECTION_OVERLAY_LAYER_NAME,
    zIndex: 8,

    update: (canvas: OverlayCanvas) => {
      // An explicit update without a scheduled frame remeasures the scene.
      const previousSingle = geometry?.single
      const frame = pending ?? readFrame(deps)
      const { ids, editing, hover } = frame

      if (
        !pending ||
        dirty ||
        measured?.ids !== ids ||
        measured.count !== frame.count ||
        measured.editing !== editing
      ) {
        geometry =
          !editing && ids.size
            ? measureSelection(deps, ids, frame.scale)
            : undefined
        measured = frame
        order = undefined
      }

      pending = undefined
      const single = geometry?.single
      const bounds = geometry?.bounds
        ? projectBox(geometry.bounds, measured, frame)
        : null
      const unchanged =
        last &&
        !previousSingle &&
        !single &&
        !hover &&
        !last.hover &&
        last.editing === editing &&
        painted?.x === bounds?.x &&
        painted?.y === bounds?.y &&
        painted?.width === bounds?.width &&
        painted?.height === bounds?.height

      const finish = () => {
        last = frame
        painted = bounds
        dirty = false
        moved = false
        hoverDirty = false
      }

      if (unchanged) {
        finish()

        return false
      }

      canvas.clear()
      if (bounds) {
        drawBoundsOutline(
          canvas,
          bounds,
          SELECTION_STROKE_COLOR,
          SELECTION_OVERLAY_STROKE_WIDTH
        )
        if (single && getElementType(deps, single) === 'vector') {
          drawVectorHoverOutline(
            canvas,
            deps,
            single,
            { x: frame.x, y: frame.y },
            frame.scale
          )
        }
      }

      if (hover) {
        const element = deps.render.getElementById(hover)

        if (element && !element.presentationSuppressed) {
          drawHoverGeometryOutline(canvas, deps, hover, element)
        }
      }

      finish()

      return true
    }
  })

  layerRegistration.shouldUpdate = () => {
    const frame = readFrame(deps)

    if (
      !dirty &&
      !moved &&
      !hoverDirty &&
      last &&
      frame.ids === last.ids &&
      frame.count === last.count &&
      frame.editing === last.editing &&
      frame.hover === last.hover &&
      ((!frame.hover && !frame.count) ||
        (frame.x === last.x &&
          frame.y === last.y &&
          frame.scale === last.scale))
    ) {
      pending = undefined

      return false
    }

    pending = frame

    return true
  }

  registerRenderLayer(layerRegistration, { override: true })

  return {
    selectionChanged(delta) {
      if (dirty) {
        return
      }

      if (
        !measured ||
        !geometry ||
        measured.ids !== delta.previous ||
        measured.count !== delta.previous.size
      ) {
        dirty = true

        return
      }

      // Geometry is in the viewport coordinates of the last measurement.
      const { x, y } = deps.render.getViewportPosition()

      if (
        measured.x !== x ||
        measured.y !== y ||
        measured.scale !== deps.render.getViewportScale()
      ) {
        dirty = true

        return
      }

      const next = extendSelection(deps, measured.scale, geometry, delta)

      if (!next) {
        dirty = true

        return
      }

      geometry = next
      measured = { ...measured, ids: delta.current, count: delta.current.size }
      order = undefined
    },

    contains({ x, y }) {
      if (
        dirty ||
        moved ||
        !painted ||
        !last ||
        last.editing ||
        !last.count ||
        last.ids !== getElementSelectionIds(deps) ||
        last.count !== last.ids.size
      ) {
        return false
      }

      return (
        x >= painted.x &&
        x <= painted.x + painted.width &&
        y >= painted.y &&
        y <= painted.y + painted.height
      )
    },

    invalidate(changes, batch) {
      if (last?.hover) {
        hoverDirty = true
      }

      if (dirty || !last?.count || last.editing) {
        return
      }

      if (batch && changes && translate(changes, batch)) {
        return
      }

      if (!changes || changes.some(affectsSelection)) {
        dirty = true
      }
    }
  }
}
