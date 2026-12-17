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
    translate?: (delta?: Point) => void
    revision?: number
    previewed?: boolean
    origins: Map<string, Point>
    points: Point[]
    camera: Point
    source?: Anchor
    targetId?: string
  } | null
  endpoint: {
    id: string
    key: 'start' | 'end'
    points: readonly [Point, Point]
  } | null
  transform: {
    kind: 'resize' | 'rotate'
    node: BoardNode
    parent: BoardNode | undefined
    handle: ResizeHandle
    start: Point
  } | null
}

export function createInteractionOperations(
  session: ReturnType<typeof createSession>,
  view: {
    get<K extends keyof ViewState>(key: K): ViewState[K]
    set<K extends 'tool' | 'preview'>(key: K, value: ViewState[K]): void
  }
) {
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
      projection.outlines.get(node.id),
      projection.arrowPresentations.get(node.id),
      projection.getTextLayout(node.id)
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

    const { worldNodes, outlines, routes } = session.projection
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
        outlines.get(id)
      )
    ) {
      return
    }

    const target = selectionTarget(node)

    return ids.includes(target.id) ? target : undefined
  }

  function hit(point: Point, exclude?: string, selecting = false) {
    let frame: BoardNode | undefined

    const candidates = session.core.getElementIdsInBounds({
      x: point.x - 6 / view.get('zoom'),
      y: point.y - 6 / view.get('zoom'),
      width: 12 / view.get('zoom'),
      height: 12 / view.get('zoom')
    })

    for (const id of session.projection.sortForPicking(candidates)) {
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
          session.projection.outlines.get(node.id)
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

  function moved(
    id: string,
    origin: Pick<Point, 'x' | 'y'>,
    dx: number,
    dy: number,
    snap = false
  ): Point {
    const node = session.projection.get(id)
    const parent = node
      ? session.projection.worldNodes.get(node.parentId)
      : undefined
    const angle = parent?.rotation ?? 0
    const cosine = angle === 0 ? 1 : Math.cos(angle)
    const sine = angle === 0 ? 0 : Math.sin(angle)
    const x = origin.x + cosine * dx + sine * dy
    const y = origin.y - sine * dx + cosine * dy

    return snap
      ? { x: Math.round(x / 5) * 5, y: Math.round(y / 5) * 5 }
      : { x, y }
  }

  function restoreMovement(gesture: InteractionState['gesture']) {
    if (gesture?.tool !== 'select' || !gesture.ids.length) {
      return
    }

    if (gesture.translate) {
      gesture.translate()
    } else if (gesture.previewed) {
      session.interactionCommands.restorePreview(gesture.ids)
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

    for (const id of candidates) {
      const node = session.projection.worldNodes.get(id)

      if (!node || node.kind === 'group') {
        continue
      }

      const data = session.core.getElementMetadata(id)

      if (data?.lock || data?.visible === false || !touches(node, bounds)) {
        continue
      }

      const target = selectionTarget(node)

      if (target !== node) {
        const group = session.core.getElementMetadata(target.id)

        if (group?.lock || group?.visible === false) {
          continue
        }
      }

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
    hit,
    moved,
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

    textTarget(screen: Point) {
      const target = hit(world(screen))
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
        target =
          (tool === 'select' ? selectedHit(screen, start) : undefined) ??
          hit(start, undefined, tool === 'select')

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

      // Inside a hollow shape, release selects it but dragging starts an area.
      const tolerance = 6 / view.get('zoom')
      const interior =
        tool === 'select' &&
        target &&
        session.projection.outlines.has(target.id) &&
        (!isFillVisible(target) || target.fillOpacity === 0) &&
        !touches(target, {
          x: start.x - tolerance,
          y: start.y - tolerance,
          width: 2 * tolerance,
          height: 2 * tolerance
        })

      if (tool === 'select' && !interior) {
        if (target) {
          let next = view.get('selected')

          if (shift) {
            next = [...new Set([...view.get('selected'), target.id])]
          } else if (!view.get('selected').includes(target.id)) {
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

      const origins = new Map<string, Point>()

      for (const id of ids) {
        const node = session.projection.get(id)

        if (node) {
          origins.set(id, { x: node.x, y: node.y })
        }
      }

      interaction.gesture = {
        start,
        screen,
        tool,
        ids,
        targetId: target?.id,
        initialSelection: view.get('selected'),
        additive: shift,
        translate: session.projection.translation.begin(ids),
        revision: session.projection.revision,
        origins,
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
        origins: new Map(),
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
      const node = session.projection.worldNodes.get(id)
      const local = session.projection.get(id)

      if (node && local) {
        interaction.transform = {
          kind,
          node,
          parent: session.projection.worldNodes.get(node.parentId),
          handle,
          start: world(screen)
        }
      }
    },

    move(interaction: InteractionState, screen: Point, shift = false) {
      if (interaction.segment) {
        segmentDrag.move(interaction.segment, world(screen))

        return
      }

      if (interaction.label) {
        labelDrag.move(interaction.label, world(screen))

        return
      }

      if (interaction.endpoint) {
        const id = interaction.endpoint.id
        const values = endpointValues(interaction, screen)

        if (values) {
          session.interactionCommands.preview([{ id, values }])
        }

        return
      }

      if (interaction.transform) {
        const id = interaction.transform.node.id

        session.interactionCommands.preview([
          { id, values: transformValues(interaction, screen, shift) }
        ])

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

      const p = world(screen)

      if (
        !session.readOnly &&
        interaction.gesture.tool === 'select' &&
        interaction.gesture.ids.length
      ) {
        const active = interaction.gesture

        if (active.translate) {
          if (active.revision === session.projection.revision) {
            active.translate({
              x: p.x - active.start.x,
              y: p.y - active.start.y
            })

            return
          }

          active.translate()
          active.translate = undefined
        }

        const updates: { id: string; values: Point }[] = []

        for (const [id, origin] of active.origins) {
          const values = moved(
            id,
            origin,
            p.x - active.start.x,
            p.y - active.start.y
          )
          const current = session.projection.get(id)

          if (current?.x !== values.x || current.y !== values.y) {
            updates.push({ id, values })
          }
        }

        if (updates.length) {
          active.previewed = true
          session.interactionCommands.preview(updates)
          active.revision = session.projection.revision
        }
      }

      if (
        interaction.gesture.tool === 'select' &&
        !interaction.gesture.ids.length
      ) {
        marquee(interaction.gesture, p)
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
        const route =
          interaction.gesture.tool === 'arrow'
            ? session.projection.previewConnection(
                interaction.gesture.start,
                p,
                interaction.gesture.source ?? anchor(interaction.gesture.start),
                anchor(p)
              )
            : undefined

        set('preview', {
          tool: interaction.gesture.tool,
          start: interaction.gesture.start,
          end: p,
          points: route ? route.points : [...interaction.gesture.points],
          blocked: route?.blocked
        })
      }
    },

    end(interaction: InteractionState, screen: Point, shift = false) {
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
      if (interaction.endpoint) {
        const id = interaction.endpoint.id
        const values = endpointValues(interaction, screen)

        interaction.endpoint = null
        session.interactionCommands.restorePreview([id])
        if (values) {
          session.interactionCommands.update([id], values)
        }

        return
      }

      if (interaction.transform) {
        const id = interaction.transform.node.id
        const values = transformValues(interaction, screen, shift)

        interaction.transform = null
        session.interactionCommands.restorePreview([id])
        session.interactionCommands.update([id], values)

        return
      }

      const g = interaction.gesture

      interaction.gesture = null
      if (!g || g.tool === 'hand') {
        return
      }

      const p = world(screen),
        dx = p.x - g.start.x,
        dy = p.y - g.start.y

      if (g.tool === 'select') {
        const commit =
          !session.readOnly && g.ids.length && Math.hypot(dx, dy) > 2
        const keepPreview =
          commit &&
          g.previewed &&
          g.revision === session.projection.revision &&
          !session.projection.frameIds.size

        if (!keepPreview) {
          restoreMovement(g)
        }

        if (commit) {
          const updates: { id: string; x: number; y: number }[] = []
          const returned: { id: string; values: Point }[] = []

          for (const [id, o] of g.origins) {
            const values = moved(id, o, dx, dy, true)

            updates.push({ id, x: values.x, y: values.y })
            if (!keepPreview) {
              continue
            }

            // As in Design, an axis returning to its authored value won't
            // produce a publication. Correct only those local preview rows.
            const current = session.projection.get(id)

            if (
              (values.x === o.x && values.x !== current?.x) ||
              (values.y === o.y && values.y !== current?.y)
            ) {
              returned.push({ id, values })
            }
          }

          try {
            if (returned.length) {
              session.interactionCommands.preview(returned)
            }

            session.interactionCommands.move(updates)
          } catch (error) {
            if (keepPreview) {
              restoreMovement(g)
            }

            throw error
          }
        } else if (!g.ids.length && Math.hypot(dx, dy) > 2) {
          marquee(g, p)
        } else if (g.targetId && Math.hypot(dx, dy) <= 2) {
          if (!g.additive) {
            select([g.targetId])
          } else if (!g.ids.length) {
            select([...new Set([...g.initialSelection, g.targetId])])
          }
        }

        if (Math.hypot(dx, dy) > 2) {
          editTarget = undefined
        }

        return
      }

      if (session.readOnly) {
        return
      }

      const endAnchor = g.tool === 'arrow' ? anchor(p) : null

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
          patch.start = g.source ?? anchor(g.start)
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
