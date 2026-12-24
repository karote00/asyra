import type { TransformOrigin } from './transforms'
import { createSelectionView } from '../projections/selection'
import { DRAG_THRESHOLD_PX } from '../features/interaction'
import { movementDelta } from './grid'
import { movementPreview, movementOrigins, commitMovement } from './movement'
import { createSegmentDrag, type SegmentDrag } from './arrow-segments'
import { createLabelDrag, type LabelDrag } from './arrow-label'
import {
  resizeFromAnchor,
  rotateAroundCenter,
  type ResizeHandle
} from '../domain/transform'
import { PresetSystemPropertyKeys } from '@asyra/preset'
import type { createSession } from '../init/session'
import {
  CONNECTION_ANCHORS,
  canBindArrowTarget,
  type ConnectionSide
} from '../domain/connections'
import { resolveSelectionIds, touchesMarquee } from '../domain/marquee'
import { MAX_BORDER_WIDTH, isFillVisible } from '../domain/model'
import { hitNode, inversePoint, transformPoint } from '../domain/geometry'
import type {
  BoardValues,
  BoardNode,
  NodeKind,
  Point,
  Anchor
} from '../domain/model'
import type { Tool, ViewState } from '../controllers/board'

type Gesture = NonNullable<InteractionState['gesture']>

function admitSelectionDrag(g: Gesture, screen: Point, admitted = false) {
  if (!g.dragging) {
    g.dragging =
      admitted ||
      Math.hypot(screen.x - g.screen.x, screen.y - g.screen.y) >=
        DRAG_THRESHOLD_PX
  }

  return g.dragging
}

export interface InteractionState {
  [key: string]: unknown
  segment: SegmentDrag | null
  label: LabelDrag | null
  gesture: {
    start: Point
    screen: Point
    tool: Tool
    ids: readonly string[]
    initialSelection: readonly string[]
    additive: boolean
    revision?: number
    marquee?: { bounds: import('@asyra/utils').Rect; hits: Map<string, string> }
    previewed?: boolean
    origins?: ReturnType<typeof movementOrigins>
    latest?: Point
    input?: Point
    dragging?: boolean
    bypassGrid?: boolean
    scale?: number
    points: Point[]
    camera: Point
    source?: Anchor
    connection?: {
      start: Anchor | null
      end: Anchor | null
      point: Point
      revision: number
    }
    targetId?: string
  } | null
  endpoint: {
    id: string
    key: 'start' | 'end'
    points: readonly [Point, Point]
    sample?: HandleSample
  } | null
  transform:
    | (TransformOrigin & {
        kind: 'resize' | 'rotate'
        node: BoardNode
        sample?: HandleSample
        parent: BoardNode | undefined
        handle: ResizeHandle
        start: Point
      })
    | null
}

interface HandleSample {
  screen: Point
  revision: number
  shift: boolean
  commit: () => void
}

export function createInteractionOperations(
  session: ReturnType<typeof createSession>,
  view: {
    get<K extends keyof ViewState>(key: K): ViewState[K]
    set<K extends 'tool' | 'preview'>(key: K, value: ViewState[K]): void
  }
) {
  const selection = createSelectionView(session.core)
  const segmentDrag = createSegmentDrag(session)
  const labelDrag = createLabelDrag(session)
  const set = view.set
  let editTarget: string | undefined

  function transformValues(
    interaction: InteractionState,
    screen: Point,
    shift = false
  ) {
    if (!interaction.transform) {
      return {}
    }

    const { node, start, kind, parent, handle } = interaction.transform
    const point = world(screen)
    const pose: Partial<BoardValues> & { x: number; y: number } =
      kind === 'resize'
        ? resizeFromAnchor(
            node,
            start,
            point,
            handle,
            shift || node.kind === 'group',
            session.projection.definition(node.nodeType)?.resize
          )
        : rotateAroundCenter(node, start, point, shift)

    if (parent) {
      const local = inversePoint(parent, { x: pose.x, y: pose.y })

      return {
        ...pose,
        ...local,
        ...(pose.rotation === undefined
          ? {}
          : { rotation: pose.rotation - parent.rotation })
      }
    }

    return pose
  }

  const world = (p: Point): Point => ({
    x: (p.x - view.get('camera').x) / view.get('zoom'),
    y: (p.y - view.get('camera').y) / view.get('zoom')
  })

  function selectionTarget(node: BoardNode) {
    let target = node
    let parent = session.projection.worldNodes.get(target.parentId)

    while (parent?.kind === 'group') {
      target = parent
      parent = session.projection.worldNodes.get(target.parentId)
    }

    return target
  }

  function touches(
    node: BoardNode,
    bounds: Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>
  ) {
    const projection = session.projection

    return touchesMarquee(
      bounds,
      node,
      projection.outline(node.id, node),
      projection.arrowPresentations.get(node.id),
      projection.getTextLayout(node.id, node)
    )
  }

  // The rendered target is only a candidate. A transparent corner of a
  // selected ellipse must still admit the object underneath or a marquee.
  function selectedHit(screen: Point, point: Point) {
    const ids = view.get('selected')

    if (!ids.length) {
      return
    }

    const id = session.core.getElementIdAtClientPos(screen)

    if (!id) {
      return
    }

    const { worldNodes, routes } = session.projection
    const node = worldNodes.get(id)

    if (
      !node ||
      node.kind === 'group' ||
      node.kind === 'frame' ||
      !hitNode(
        node,
        point,
        routes.get(id)?.points,
        6 / view.get('zoom'),
        session.projection.outline(id)
      )
    ) {
      return
    }

    const target = selectionTarget(node)

    return selection.membership().has(target.id) ? target : undefined
  }

  function hit(point: Point, exclude?: string, selecting = false) {
    let frame: BoardNode | undefined

    const candidates = session.core.getElementIdsInBounds({
      x: point.x - 6 / view.get('zoom'),
      y: point.y - 6 / view.get('zoom'),
      width: 12 / view.get('zoom'),
      height: 12 / view.get('zoom')
    })

    for (const id of candidates.reverse()) {
      const node = session.projection.worldNodes.get(id)

      if (!node || id === exclude || (selecting && node.kind === 'group')) {
        continue
      }

      const label = session.projection.arrowPresentations.get(id)?.label
      const local = label ? inversePoint(node, point) : undefined
      const hitsLabel =
        label &&
        local &&
        local.x >= label.x &&
        local.x <= label.x + label.width &&
        local.y >= label.y &&
        local.y <= label.y + label.height

      if (
        !hitsLabel &&
        !hitNode(
          node,
          point,
          session.projection.routes.get(node.id)?.points,
          6 / view.get('zoom'),
          session.projection.outline(node.id)
        )
      ) {
        continue
      }

      if (node.kind === 'frame') {
        frame ??= node
        continue
      }

      return selectionTarget(node)
    }

    return frame
  }

  function pickSelection(screen: Point, start: Point) {
    const target = selectedHit(screen, start) ?? hit(start, undefined, true)
    const tolerance = 6 / view.get('zoom')
    const interior =
      target &&
      session.projection.paths.has(target.id) &&
      (!isFillVisible(target) || target.fillOpacity === 0) &&
      !touches(target, {
        x: start.x - tolerance,
        y: start.y - tolerance,
        width: 2 * tolerance,
        height: 2 * tolerance
      })

    return {
      target,
      interior,
      screen,
      start,
      scale: view.get('zoom'),
      revision: session.projection.revision
    }
  }

  let hovered: ReturnType<typeof pickSelection> | undefined

  function pressSelection(screen: Point, start: Point) {
    const pick = hovered

    if (
      pick &&
      pick.revision === session.projection.revision &&
      pick.scale === view.get('zoom') &&
      pick.screen.x === screen.x &&
      pick.screen.y === screen.y &&
      pick.start.x === start.x &&
      pick.start.y === start.y
    ) {
      return pick
    }

    return undefined
  }

  function select(ids: readonly string[]) {
    const current = view.get('selected')

    if (
      current.length !== ids.length ||
      ids.some((id, i) => id !== current[i])
    ) {
      session.interactionCommands.select(ids)
    }
  }

  function camera(position: Point, zoom = view.get('zoom')) {
    session.core.setSystemProperty(PresetSystemPropertyKeys.ZOOM, zoom)
    session.core.setSystemProperty(
      PresetSystemPropertyKeys.VIEWPORT_POSITION,
      position
    )
  }

  function anchor(point: Point, exclude?: string): Anchor | null {
    const target = hit(point, exclude)

    if (!target || !canBindArrowTarget(target)) {
      return null
    }

    const local = inversePoint(target, point)
    const ports = session.projection.definition(target.nodeType)?.ports

    if (ports) {
      const distance = ([u, v]: readonly [number, number]) =>
        Math.hypot(local.x - target.width * u, local.y - target.height * v)

      const [u, v] = Object.values(ports).reduce((a, b) =>
        distance(a) <= distance(b) ? a : b
      )

      return { targetId: target.id, u, v }
    }

    return {
      targetId: target.id,
      u: Math.max(0, Math.min(1, local.x / target.width)),
      v: Math.max(0, Math.min(1, local.y / target.height))
    }
  }

  function endpointValues(interaction: InteractionState, screen: Point) {
    if (!interaction.endpoint) {
      return
    }

    const node = session.projection.worldNodes.get(interaction.endpoint.id)

    if (!node) {
      return
    }

    const point = world(screen)
    const index = interaction.endpoint.key === 'start' ? 0 : 1

    return {
      points: interaction.endpoint.points.map((p, i) =>
        inversePoint(node, i === index ? point : p)
      ),
      [interaction.endpoint.key]: anchor(point, interaction.endpoint.id)
    }
  }

  function presentHandle(
    interaction: InteractionState,
    screen: Point,
    shift: boolean
  ) {
    const handle = interaction.endpoint ?? interaction.transform

    if (!handle) {
      return
    }

    const { sample } = handle

    if (
      sample &&
      sample.screen.x === screen.x &&
      sample.screen.y === screen.y &&
      sample.shift === shift &&
      sample.revision === session.projection.revision
    ) {
      return sample.commit
    }

    const id = 'node' in handle ? handle.node.id : handle.id
    const values = interaction.endpoint
      ? endpointValues(interaction, screen)
      : transformValues(interaction, screen, shift)

    if (!values) {
      return
    }

    const commit = session.interactionCommands.preview(
      [{ id, values }],
      interaction.transform ?? undefined
    )

    if (!commit) {
      return
    }

    handle.sample = {
      screen,
      shift,
      revision: session.projection.revision,
      commit
    }

    return commit
  }

  function sampleMovement(
    active: Gesture,
    screen: Point,
    bypassGrid: boolean,
    ending = false
  ) {
    const scale = view.get('zoom')
    const invalidated =
      active.origins !== undefined &&
      active.revision !== session.projection.revision

    if (
      !invalidated &&
      active.input?.x === screen.x &&
      active.input.y === screen.y &&
      active.scale === scale &&
      (ending || active.bypassGrid === bypassGrid)
    ) {
      return
    }

    const point = world(screen)

    active.origins ??= movementOrigins(
      session.core,
      session.projection,
      active.ids
    )
    const delta = movementDelta(
      point,
      active.start,
      active.origins.origin ?? active.start,
      scale,
      bypassGrid
    )
    const next = { x: active.start.x + delta.x, y: active.start.y + delta.y }
    const updates = movementPreview(
      session.projection,
      active.origins,
      active.start,
      active.latest ?? active.start,
      next,
      invalidated
    )

    if ('fields' in updates) {
      active.previewed = true
      session.interactionCommands.preview(updates)
    }

    active.input = screen
    active.bypassGrid = bypassGrid
    active.scale = scale
    active.latest = next
    active.revision = session.projection.revision
  }

  function restoreMovement(gesture: InteractionState['gesture']) {
    if (gesture?.tool !== 'select' || !gesture.ids.length) {
      return
    }

    if (gesture.previewed) {
      if (
        gesture.origins &&
        gesture.latest &&
        gesture.revision === session.projection.revision
      ) {
        const updates = movementPreview(
          session.projection,
          gesture.origins,
          gesture.start,
          gesture.latest,
          gesture.start,
          false
        )

        if ('fields' in updates) {
          session.interactionCommands.preview(updates)
        }
      } else {
        session.interactionCommands.restorePreview(gesture.ids)
      }
    }
  }

  function marquee(g: NonNullable<InteractionState['gesture']>, point: Point) {
    const bounds = {
      x: Math.min(g.start.x, point.x),
      y: Math.min(g.start.y, point.y),
      width: Math.abs(point.x - g.start.x),
      height: Math.abs(point.y - g.start.y)
    }
    // Core indexes shape geometry, while the outer half of a stroke can
    // extend past it. Only widen candidate discovery, never the actual test.
    const candidates = session.core.getElementIdsInBounds({
      x: bounds.x - MAX_BORDER_WIDTH / 2,
      y: bounds.y - MAX_BORDER_WIDTH / 2,
      width: bounds.width + MAX_BORDER_WIDTH,
      height: bounds.height + MAX_BORDER_WIDTH
    })
    const ids = new Set<string>()
    const workspace = session.core.getCurrentWorkspaceId()

    const previous = g.marquee
    // A true intersection stays true while the rectangle expands. Still use
    // Render's current candidates and order, including on selection reversals.
    const reuse =
      previous &&
      g.revision === session.projection.revision &&
      bounds.x <= previous.bounds.x &&
      bounds.y <= previous.bounds.y &&
      bounds.x + bounds.width >= previous.bounds.x + previous.bounds.width &&
      bounds.y + bounds.height >= previous.bounds.y + previous.bounds.height
    const hits = reuse ? previous.hits : new Map<string, string>()

    g.marquee = { bounds, hits }
    for (const id of candidates) {
      const cached = hits.get(id)

      if (cached) {
        ids.add(cached)
        continue
      }

      const node = session.projection.worldNodes.read(id)

      if (!node || node.kind === 'group') {
        continue
      }

      const data = session.core.getElementMetadata(id)

      if (data?.lock || data?.visible === false || !touches(node, bounds)) {
        continue
      }

      const target = node.parentId === workspace ? node : selectionTarget(node)

      if (target !== node) {
        const group = session.core.getElementMetadata(target.id)

        if (group?.lock || group?.visible === false) {
          continue
        }
      }

      hits.set(id, target.id)
      ids.add(target.id)
    }

    select(
      resolveSelectionIds(
        [...ids],
        g.initialSelection,
        g.additive ? 'toggle' : 'replace'
      )
    )
  }

  return {
    world,

    hover(screen: Point) {
      hovered =
        view.get('tool') === 'select'
          ? pickSelection(screen, world(screen))
          : undefined
    },

    hit,
    camera,

    beginSegment(
      interaction: InteractionState,
      index: number,
      screen: Point,
      clickCount = 1,
      shift = false
    ) {
      const ids = view.get('selected')

      if (clickCount < 2) {
        editTarget = !shift && ids.length === 1 ? ids[0] : undefined
      } else if (shift || editTarget !== ids[0]) {
        editTarget = undefined
      }

      if (view.get('tool') === 'select' && ids.length === 1 && ids[0]) {
        interaction.segment = segmentDrag.begin(
          ids[0],
          index,
          world(screen),
          2 / view.get('zoom')
        )
      }
    },

    beginLabel(interaction: InteractionState, screen: Point) {
      const ids = view.get('selected')

      if (ids.length === 1 && ids[0]) {
        interaction.label = labelDrag.begin(ids[0], world(screen))
      }
    },

    textTarget() {
      const target = editTarget
        ? session.projection.worldNodes.get(editTarget)
        : undefined
      const admitted =
        target?.id === editTarget &&
        view.get('tool') === 'select' &&
        view.get('selected').length === 1 &&
        view.get('selected')[0] === target?.id

      editTarget = undefined

      return admitted ? target : undefined
    },

    begin(
      interaction: InteractionState,
      screen: Point,
      shift = false,
      pan = false,
      clickCount = 1
    ) {
      const start = world(screen),
        tool = pan ? 'hand' : view.get('tool'),
        pick = tool === 'select' ? pressSelection(screen, start) : undefined,
        target = pick?.target

      if (clickCount < 2) {
        editTarget =
          tool === 'select' &&
          !shift &&
          view.get('selected').length === 1 &&
          view.get('selected')[0] === target?.id
            ? target?.id
            : undefined
      } else if (shift || tool !== 'select' || editTarget !== target?.id) {
        editTarget = undefined
      }

      const interior = pick?.interior

      if (tool === 'select' && !interior) {
        if (target) {
          let next = view.get('selected')

          if (shift) {
            next = [...new Set([...view.get('selected'), target.id])]
          } else if (!selection.membership().has(target.id)) {
            next = [target.id]
          }

          if (next !== view.get('selected')) {
            select(next)
          }
        } else if (!shift) {
          select([])
        }
      }

      const ids =
        tool === 'select' && target && !interior ? view.get('selected') : []

      interaction.gesture = {
        start,
        screen,
        tool,
        ids,
        targetId: target?.id,
        initialSelection: view.get('selected'),
        additive: shift,
        revision: session.projection.revision,
        points: [start],
        camera: view.get('camera')
      }
    },

    beginConnection(
      interaction: InteractionState,
      side: ConnectionSide,
      screen: Point
    ) {
      if (
        session.readOnly ||
        view.get('tool') !== 'select' ||
        view.get('selected').length !== 1
      ) {
        return
      }

      const node = session.projection.worldNodes.get(
        view.get('selected')[0] ?? ''
      )

      if (!node || !canBindArrowTarget(node)) {
        return
      }

      const ports: Readonly<Record<string, readonly [number, number]>> =
        session.projection.definition(node.nodeType)?.ports ??
        CONNECTION_ANCHORS

      const port = ports[side]

      if (!Object.hasOwn(ports, side) || !port) {
        return
      }

      const [u, v] = port
      const start = transformPoint(node, {
        x: node.width * u,
        y: node.height * v
      })

      interaction.gesture = {
        start,
        screen,
        tool: 'arrow',
        ids: [],
        initialSelection: [],
        additive: false,
        points: [start],
        camera: view.get('camera'),
        source: { targetId: node.id, u, v }
      }
    },

    beginEndpoint(interaction: InteractionState, key: 'start' | 'end') {
      if (session.readOnly) {
        return
      }

      const id = view.get('selected')[0] ?? ''
      const points = session.projection.geometry.get(id)

      if (points) {
        interaction.endpoint = { id, key, points }
      }
    },

    beginTransform(
      interaction: InteractionState,
      kind: 'resize' | 'rotate',
      screen: Point,
      handle: ResizeHandle = 'se'
    ) {
      if (session.readOnly) {
        return
      }

      const id = view.get('selected')[0] ?? ''
      const node = session.projection.selectionNode(
        id,
        session.projection.worldNodes.get(id)
      )
      const local = session.projection.get(id)

      if (node && local) {
        interaction.transform = {
          kind,
          node,
          local,
          layout:
            local.kind === 'group'
              ? session.projection.groupLayout(id)
              : undefined,
          parent: session.projection.worldNodes.get(node.parentId),
          handle,
          start: world(screen)
        }
      }
    },

    move(
      interaction: InteractionState,
      screen: Point,
      shift = false,
      bypassGrid = false,
      dragAdmitted = false
    ) {
      if (interaction.segment) {
        segmentDrag.move(interaction.segment, world(screen))

        return
      }

      if (interaction.label) {
        labelDrag.move(interaction.label, world(screen))

        return
      }

      if (interaction.endpoint || interaction.transform) {
        presentHandle(interaction, screen, shift)

        return
      }

      if (!interaction.gesture) {
        return
      }

      if (interaction.gesture.tool === 'hand') {
        camera({
          x:
            interaction.gesture.camera.x +
            screen.x -
            interaction.gesture.screen.x,
          y:
            interaction.gesture.camera.y +
            screen.y -
            interaction.gesture.screen.y
        })

        return
      }

      const g = interaction.gesture

      if (g.tool === 'select') {
        if (!admitSelectionDrag(g, screen, dragAdmitted)) {
          return
        }

        if (g.ids.length) {
          if (!session.readOnly) {
            sampleMovement(g, screen, bypassGrid)
          }

          return
        }
      }

      const p = world(screen)

      if (g.tool === 'select') {
        marquee(g, p)
        g.input = screen
        g.revision = session.projection.revision
      }

      if (interaction.gesture.tool === 'draw') {
        const last = interaction.gesture.points.at(-1)

        if (
          interaction.gesture.points.length < 99999 &&
          (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 0.5)
        ) {
          interaction.gesture.points.push(p)
        }
      }

      if (
        interaction.gesture.tool !== 'select' ||
        !interaction.gesture.ids.length
      ) {
        let route

        if (g.tool === 'arrow') {
          const revision = session.projection.revision
          const start =
            g.connection?.revision === revision
              ? g.connection.start
              : (g.source ?? anchor(g.start))
          const end = anchor(p)

          g.connection = { start, end, point: p, revision }
          route = session.projection.previewConnection(g.start, p, start, end)
        }

        set('preview', {
          tool: interaction.gesture.tool,
          start: interaction.gesture.start,
          end: p,
          points: route ? route.points : [...interaction.gesture.points],
          blocked: route?.blocked
        })
      }
    },

    end(
      interaction: InteractionState,
      screen: Point,
      shift = false,
      bypassGrid = false
    ) {
      if (interaction.segment) {
        segmentDrag.end(interaction.segment, world(screen))
        interaction.segment = null

        return
      }

      if (interaction.label) {
        labelDrag.end(interaction.label, world(screen))
        interaction.label = null

        return
      }

      set('preview', null)
      const handle = interaction.endpoint ?? interaction.transform

      if (handle) {
        const id = 'node' in handle ? handle.node.id : handle.id

        try {
          const commit = interaction.endpoint
            ? interaction.endpoint.sample?.commit
            : presentHandle(interaction, screen, shift)

          if (commit) {
            commit()
          } else {
            session.interactionCommands.restorePreview([id])
          }
        } catch (error) {
          session.interactionCommands.restorePreview([id])
          throw error
        } finally {
          interaction.transform = null
          interaction.endpoint = null
        }

        return
      }

      const g = interaction.gesture

      interaction.gesture = null
      if (!g || g.tool === 'hand') {
        return
      }

      if (g.tool === 'select') {
        const dragged = admitSelectionDrag(g, screen)

        if (dragged && !session.readOnly && g.ids.length) {
          try {
            sampleMovement(g, screen, bypassGrid, true)
            if (g.origins) {
              commitMovement(session.core, g.origins)
            }
          } catch (error) {
            restoreMovement(g)
            throw error
          }
        } else if (g.previewed) {
          restoreMovement(g)
        }

        if (g.targetId && !dragged) {
          if (!g.additive) {
            select([g.targetId])
          } else if (!g.ids.length) {
            select([...new Set([...g.initialSelection, g.targetId])])
          }
        }

        if (dragged) {
          editTarget = undefined
        }

        return
      }

      if (
        g.tool === 'arrow' &&
        (!g.connection || g.connection.revision !== session.projection.revision)
      ) {
        return
      }

      const p = g.connection?.point ?? world(screen),
        dx = p.x - g.start.x,
        dy = p.y - g.start.y

      if (session.readOnly) {
        return
      }

      const endAnchor = g.connection?.end ?? null

      if (
        g.source &&
        (Math.hypot(screen.x - g.screen.x, screen.y - g.screen.y) < 4 ||
          endAnchor?.targetId === g.source.targetId)
      ) {
        return
      }

      const x = Math.min(g.start.x, p.x),
        y = Math.min(g.start.y, p.y)
      const small = Math.hypot(dx, dy) < 4
      const patch: Partial<BoardValues> = {
        x,
        y,
        width: small ? 180 : Math.max(1, Math.abs(dx)),
        height: small ? 120 : Math.max(1, Math.abs(dy))
      }

      if (g.tool === 'draw' || g.tool === 'arrow') {
        const samples = g.tool === 'draw' ? [...g.points, p] : [g.start, p]
        const bounds = samples.reduce(
          (box, point) => ({
            minX: Math.min(box.minX, point.x),
            minY: Math.min(box.minY, point.y),
            maxX: Math.max(box.maxX, point.x),
            maxY: Math.max(box.maxY, point.y)
          }),
          { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
        )
        const { minX, minY } = bounds

        patch.x = minX
        patch.y = minY
        patch.width = Math.max(1, bounds.maxX - minX)
        patch.height = Math.max(1, bounds.maxY - minY)
        patch.points = samples.map((point) => ({
          x: point.x - minX,
          y: point.y - minY
        }))
        patch.fill = 'none'
        if (g.tool === 'arrow') {
          patch.start = g.connection?.start ?? null
          patch.end = endAnchor
        }
      }

      if (g.tool === 'note') {
        patch.text = 'New note'
      }

      if (g.tool === 'text') {
        patch.text = 'Type something'
        patch.fill = 'none'
        patch.borderStyle = 'none'
      }

      if (g.tool === 'frame') {
        patch.text = 'Frame'
        patch.fill = 'none'
        patch.textAlign = 'left'
        patch.verticalAlign = 'top'
      }

      session.interactionCommands.selectResult(() => [
        session.interactionCommands.create(g.tool as NodeKind, patch)
      ])
      set('tool', 'select')
    },

    cancel(interaction: InteractionState) {
      editTarget = undefined
      if (interaction.segment) {
        segmentDrag.cancel(interaction.segment)
      }

      interaction.segment = null
      if (interaction.label) {
        labelDrag.cancel(interaction.label)
      }

      interaction.label = null
      if (interaction.endpoint) {
        session.interactionCommands.restorePreview([interaction.endpoint.id])
      }

      interaction.endpoint = null
      set('preview', null)
      if (interaction.transform) {
        session.interactionCommands.restorePreview([
          interaction.transform.node.id
        ])
      }

      interaction.transform = null
      restoreMovement(interaction.gesture)
      interaction.gesture = null
    }
  }
}
