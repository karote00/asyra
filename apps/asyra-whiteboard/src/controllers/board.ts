import {
  resizeFromAnchor,
  rotateAroundCenter,
  type ResizeHandle
} from '../domain/transform'
import { worldBounds } from '../domain/bounds'
import type { ClipboardNode } from '../common-apis/board'
import { PresetSystemPropertyKeys } from '@asyra/preset'
import type { createSession } from '../init/session'
import {
  CONNECTION_ANCHORS,
  canBindArrowTarget,
  type ConnectionSide
} from '../domain/connections'
import { hitNode, inversePoint, transformPoint } from '../domain/geometry'
import type {
  BoardValues,
  BoardNode,
  NodeKind,
  Point,
  Anchor
} from '../domain/model'
export const TOOL_IDS = [
  'select',
  'hand',
  'rectangle',
  'ellipse',
  'note',
  'text',
  'draw',
  'arrow',
  'frame'
] as const

export type Tool = (typeof TOOL_IDS)[number]
export interface ViewState {
  tool: Tool
  selected: readonly string[]
  zoom: number
  camera: Point
  status: string
  preview: {
    tool: Tool
    start: Point
    end: Point
    points: readonly Point[]
    blocked?: boolean
  } | null
  draft: { id: string; text: string } | null
}

export function createBoardController(
  session: ReturnType<typeof createSession>
) {
  let state: ViewState = {
    tool: 'select',
    selected: [],
    zoom: 1,
    camera: { x: 0, y: 0 },
    status: 'Ready',
    draft: null,
    preview: null
  }
  const listeners = new Map<keyof ViewState, Set<() => void>>()
  let gesture: {
    start: Point
    screen: Point
    tool: Tool
    ids: readonly string[]
    origins: Map<string, Point>
    points: Point[]
    camera: Point
    source?: Anchor
  } | null = null
  let endpoint: {
    id: string
    key: 'start' | 'end'
    points: readonly [Point, Point]
  } | null = null
  let clipboard: ClipboardNode[] = []
  let transform: {
    kind: 'resize' | 'rotate'
    node: BoardNode
    parent: BoardNode | undefined
    handle: ResizeHandle
    start: Point
  } | null = null

  function transformValues(screen: Point, shift = false) {
    if (!transform) {
      return {}
    }

    const { node, start, kind, parent, handle } = transform
    const point = world(screen)
    const pose: Partial<BoardValues> & { x: number; y: number } =
      kind === 'resize'
        ? resizeFromAnchor(
            node,
            start,
            point,
            handle,
            shift || node.kind === 'group'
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

  function set<K extends keyof ViewState>(key: K, value: ViewState[K]) {
    state = { ...state, [key]: value }
    listeners.get(key)?.forEach((fn) => fn())
  }

  function run(action: () => unknown) {
    try {
      action()
      set('status', 'Ready')

      return true
    } catch (error) {
      set('status', error instanceof Error ? error.message : String(error))

      return false
    }
  }

  const world = (p: Point): Point => ({
    x: (p.x - state.camera.x) / state.zoom,
    y: (p.y - state.camera.y) / state.zoom
  })

  function hit(point: Point, exclude?: string) {
    let frame: BoardNode | undefined

    const candidates = session.core.getElementIdsInBounds({
      x: point.x - 6 / state.zoom,
      y: point.y - 6 / state.zoom,
      width: 12 / state.zoom,
      height: 12 / state.zoom
    })

    for (const id of session.projection.sortForPicking(candidates)) {
      const node = session.projection.worldNodes.get(id)

      if (!node || id === exclude) {
        continue
      }

      if (
        !hitNode(
          node,
          point,
          session.projection.routes.get(node.id)?.points,
          6 / state.zoom,
          session.projection.outlines.get(node.id)
        )
      ) {
        continue
      }

      if (node.kind === 'frame') {
        frame ??= node
        continue
      }

      let target = node
      let parent = session.projection.worldNodes.get(target.parentId)

      while (parent?.kind === 'group') {
        target = parent
        parent = session.projection.worldNodes.get(target.parentId)
      }

      return target
    }

    return frame
  }

  function select(ids: readonly string[]) {
    const selected = session.commands.select(ids)

    set('selected', selected)
  }

  function camera(position: Point, zoom = state.zoom) {
    session.core.setSystemProperty(PresetSystemPropertyKeys.ZOOM, zoom)
    session.core.setSystemProperty(
      PresetSystemPropertyKeys.VIEWPORT_POSITION,
      position
    )
    set('camera', position)
    set('zoom', zoom)
  }

  function anchor(point: Point, exclude?: string): Anchor | null {
    const target = hit(point, exclude)

    if (!target || !canBindArrowTarget(target)) {
      return null
    }

    const local = inversePoint(target, point)

    return {
      targetId: target.id,
      u: Math.max(0, Math.min(1, local.x / target.width)),
      v: Math.max(0, Math.min(1, local.y / target.height))
    }
  }

  function endpointValues(screen: Point) {
    if (!endpoint) {
      return
    }

    const node = session.projection.worldNodes.get(endpoint.id)

    if (!node) {
      return
    }

    const point = world(screen)
    const index = endpoint.key === 'start' ? 0 : 1

    return {
      points: endpoint.points.map((p, i) =>
        inversePoint(node, i === index ? point : p)
      ),
      [endpoint.key]: anchor(point, endpoint.id)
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
    const x = origin.x + Math.cos(angle) * dx + Math.sin(angle) * dy
    const y = origin.y - Math.sin(angle) * dx + Math.cos(angle) * dy

    return snap
      ? { x: Math.round(x / 5) * 5, y: Math.round(y / 5) * 5 }
      : { x, y }
  }

  const controller = {
    get: <K extends keyof ViewState>(key: K) => state[key],

    subscribe(key: keyof ViewState, fn: () => void) {
      const set = listeners.get(key) ?? new Set()

      set.add(fn)
      listeners.set(key, set)

      return () => {
        set.delete(fn)
      }
    },

    select,
    world,
    run,

    tool(tool: Tool) {
      if (!TOOL_IDS.includes(tool)) {
        throw new Error('Unknown drawing tool: ' + tool)
      }

      if (session.readOnly && tool !== 'select' && tool !== 'hand') {
        return
      }

      controller.cancel()
      set('tool', tool)
    },

    dismissStatus() {
      set('status', 'Ready')
    },

    style(patch: Partial<BoardValues>) {
      return run(() => session.commands.update(state.selected, patch))
    },

    pan(dx: number, dy: number) {
      camera({ x: state.camera.x + dx, y: state.camera.y + dy })
    },

    zoom(scale: number, anchor?: Point) {
      const bounds = session.core.getCanvasBounds()

      const center =
        anchor ??
        (bounds ? { x: bounds.width / 2, y: bounds.height / 2 } : undefined)

      if (!center) {
        return
      }

      const next = Math.max(0.1, Math.min(8, scale))
      const p = world(center)

      camera({ x: center.x - p.x * next, y: center.y - p.y * next }, next)
    },

    begin(screen: Point, shift = false, pan = false) {
      const start = world(screen),
        target = hit(start),
        tool = pan ? 'hand' : state.tool

      if (tool === 'select') {
        if (target) {
          let next = state.selected

          if (shift) {
            next = [...new Set([...state.selected, target.id])]
          } else if (!state.selected.includes(target.id)) {
            next = [target.id]
          }

          select(next)
        } else if (!shift) {
          select([])
        }
      }

      gesture = {
        start,
        screen,
        tool,
        ids: state.selected,
        origins: new Map(
          state.selected.flatMap((id) => {
            const n = session.projection.get(id)

            return n ? [[id, { x: n.x, y: n.y }]] : []
          })
        ),
        points: [start],
        camera: state.camera
      }
    },

    beginConnection(side: ConnectionSide, screen: Point) {
      controller.cancel()
      if (
        session.readOnly ||
        state.tool !== 'select' ||
        state.selected.length !== 1
      ) {
        return
      }

      const node = session.projection.worldNodes.get(state.selected[0] ?? '')

      if (!node || !canBindArrowTarget(node)) {
        return
      }

      const [u, v] = CONNECTION_ANCHORS[side]
      const start = transformPoint(node, {
        x: node.width * u,
        y: node.height * v
      })

      gesture = {
        start,
        screen,
        tool: 'arrow',
        ids: [],
        origins: new Map(),
        points: [start],
        camera: state.camera,
        source: { targetId: node.id, u, v }
      }
    },

    beginEndpoint(key: 'start' | 'end') {
      controller.cancel()
      if (session.readOnly) {
        return
      }

      const id = state.selected[0] ?? ''
      const points = session.projection.geometry.get(id)

      if (points) {
        endpoint = { id, key, points }
      }
    },

    beginTransform(
      kind: 'resize' | 'rotate',
      screen: Point,
      handle: ResizeHandle = 'se'
    ) {
      if (session.readOnly) {
        return
      }

      controller.cancel()
      const id = state.selected[0] ?? ''
      const node = session.projection.worldNodes.get(id)
      const local = session.projection.get(id)

      if (node && local) {
        transform = {
          kind,
          node,
          parent: session.projection.worldNodes.get(node.parentId),
          handle,
          start: world(screen)
        }
      }
    },

    move(screen: Point, shift = false) {
      if (endpoint) {
        const id = endpoint.id
        const values = endpointValues(screen)

        if (values) {
          run(() => session.commands.preview([{ id, values }]))
        }

        return
      }

      if (transform) {
        const id = transform.node.id

        run(() =>
          session.commands.preview([
            { id, values: transformValues(screen, shift) }
          ])
        )

        return
      }

      if (!gesture) {
        return
      }

      if (gesture.tool === 'hand') {
        camera({
          x: gesture.camera.x + screen.x - gesture.screen.x,
          y: gesture.camera.y + screen.y - gesture.screen.y
        })

        return
      }

      const p = world(screen)

      if (
        !session.readOnly &&
        gesture.tool === 'select' &&
        gesture.ids.length
      ) {
        const active = gesture

        run(() =>
          session.commands.preview(
            [...active.origins].map(([id, o]) => ({
              id,
              values: {
                ...moved(id, o, p.x - active.start.x, p.y - active.start.y)
              }
            }))
          )
        )
      }

      if (gesture.tool === 'draw') {
        const last = gesture.points.at(-1)

        if (
          gesture.points.length < 99999 &&
          (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 0.5)
        ) {
          gesture.points.push(p)
        }
      }

      if (gesture.tool !== 'select' || !gesture.ids.length) {
        const route =
          gesture.tool === 'arrow'
            ? session.projection.previewConnection(
                gesture.start,
                p,
                gesture.source ?? anchor(gesture.start),
                anchor(p)
              )
            : undefined

        set('preview', {
          tool: gesture.tool,
          start: gesture.start,
          end: p,
          points: route ? route.points : gesture.points,
          blocked: route?.blocked
        })
      }
    },

    end(screen: Point, shift = false) {
      set('preview', null)
      if (endpoint) {
        const id = endpoint.id
        const values = endpointValues(screen)

        endpoint = null
        session.commands.restorePreview([id])
        if (values) {
          run(() => session.commands.update([id], values))
        }

        return
      }

      if (transform) {
        const id = transform.node.id
        const values = transformValues(screen, shift)

        transform = null
        session.commands.restorePreview([id])
        run(() => session.commands.update([id], values))

        return
      }

      const g = gesture

      gesture = null
      if (g?.tool === 'select' && g.ids.length) {
        session.commands.restorePreview(g.ids)
      }

      if (!g || g.tool === 'hand' || session.readOnly) {
        return
      }

      const p = world(screen),
        dx = p.x - g.start.x,
        dy = p.y - g.start.y

      if (g.tool === 'select') {
        if (g.ids.length && Math.hypot(dx, dy) > 2) {
          run(() =>
            session.commands.move(
              [...g.origins].map(([id, o]) => ({
                id,
                ...moved(id, o, dx, dy, true)
              }))
            )
          )
        } else if (!g.ids.length && Math.hypot(dx, dy) > 2) {
          const x = Math.min(p.x, g.start.x),
            y = Math.min(p.y, g.start.y)

          select(
            [...session.projection.worldNodes.values()]
              .map((n) => ({ id: n.id, ...worldBounds(n) }))
              .filter(
                (n) =>
                  n.x >= x &&
                  n.y >= y &&
                  n.x + n.width <= x + Math.abs(dx) &&
                  n.y + n.height <= y + Math.abs(dy)
              )
              .map((n) => n.id)
          )
        }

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

      run(() => {
        const id = session.commands.create(g.tool as NodeKind, patch)

        select([id])
      })
      set('tool', 'select')
    },

    cancel() {
      if (endpoint) {
        session.commands.restorePreview([endpoint.id])
      }

      endpoint = null
      set('preview', null)
      if (transform) {
        session.commands.restorePreview([transform.node.id])
      }

      transform = null
      if (gesture?.tool === 'select' && gesture.ids.length) {
        session.commands.restorePreview(gesture.ids)
      }

      gesture = null
      set('draft', null)
    },

    edit(screen?: Point) {
      if (session.readOnly) {
        return
      }

      const node = screen
        ? hit(world(screen))
        : session.projection.get(state.selected[0] ?? '')

      if (node) {
        select([node.id])
        set('draft', { id: node.id, text: node.text })
      }
    },

    draft(text: string) {
      if (state.draft) {
        set('draft', { ...state.draft, text })
      }
    },

    commitText() {
      const draft = state.draft

      if (draft) {
        run(() => {
          session.commands.update([draft.id], { text: draft.text })
          set('draft', null)
        })
      }
    },

    remove() {
      run(() => {
        session.commands.remove(state.selected)
        select([])
      })
    },

    async undo() {
      try {
        await session.undo()
        select(state.selected.filter((id) => session.projection.nodes.has(id)))
      } catch (e) {
        set('status', String(e))
      }
    },

    async redo() {
      try {
        await session.redo()
      } catch (e) {
        set('status', String(e))
      }
    },

    copy() {
      run(() => {
        clipboard = session.commands.copy(state.selected)
      })
    },

    paste() {
      run(() => select(session.commands.paste(clipboard)))
    },

    navigate(direction: number) {
      const ids = session.projection.getIds()

      if (!ids.length) {
        return
      }

      const index = ids.indexOf(state.selected[0] ?? '')
      const id = ids[(index + direction + ids.length) % ids.length]

      if (id) {
        select([id])
        const viewport = session.core.getCanvasBounds()
        const node = session.projection.worldNodes.get(id)

        if (!viewport || !node) {
          return
        }

        const endpoints = session.projection.geometry.get(id)
        let center = {
          x:
            node.x +
            (Math.cos(node.rotation) * node.width) / 2 -
            (Math.sin(node.rotation) * node.height) / 2,
          y:
            node.y +
            (Math.sin(node.rotation) * node.width) / 2 +
            (Math.cos(node.rotation) * node.height) / 2
        }

        if (endpoints) {
          center = {
            x: (endpoints[0].x + endpoints[1].x) / 2,
            y: (endpoints[0].y + endpoints[1].y) / 2
          }
        }

        camera({
          x: viewport.width / 2 - center.x * state.zoom,
          y: viewport.height / 2 - center.y * state.zoom
        })
      }
    },

    selectAll() {
      select(session.projection.getIds())
    },

    nudge(dx: number, dy: number) {
      run(() =>
        session.commands.move(
          state.selected.flatMap((id) => {
            const node = session.projection.get(id)

            return node ? [{ id, ...moved(id, node, dx, dy) }] : []
          })
        )
      )
    },

    align(
      alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
    ) {
      run(() => session.commands.align(state.selected, alignment))
    },

    order(direction: 'front' | 'back') {
      run(() => session.commands.order(state.selected, direction))
    },

    async copyToClipboard() {
      try {
        const nodes = session.commands.copy(state.selected)
        const ids = nodes
          .filter((node) => node.values.kind === 'image')
          .map((node) => node.values.assetId)
        const assets = ids.length ? await session.assets?.export(ids) : []

        await navigator.clipboard.writeText(
          JSON.stringify({
            format: 'board-fragment',
            version: 1,
            nodes,
            assets
          })
        )
        set('status', 'Copied')
      } catch (error) {
        set('status', `Copy failed: ${String(error)}`)
      }
    },

    async pasteFromClipboard() {
      try {
        const text = await navigator.clipboard.readText()

        if (text.length > 64 * 1024 * 1024) {
          throw new Error('Clipboard exceeds 64 MiB')
        }

        let value: unknown

        try {
          value = JSON.parse(text)
        } catch {
          value = null
        }

        const fragment = value as {
          format?: string
          version?: number
          nodes?: ClipboardNode[]
          assets?: import('../assets/store').PortableAsset[]
        } | null

        if (fragment?.format === 'board-fragment') {
          if (
            fragment.version !== 1 ||
            !Array.isArray(fragment.nodes) ||
            fragment.nodes.length > 10000
          ) {
            throw new Error('Unsupported clipboard fragment')
          }

          if (fragment.assets?.length) {
            if (!session.assets) {
              throw new Error('Missing image provider')
            }

            await session.assets.import(fragment.assets)
          }

          select(session.commands.paste(fragment.nodes))
        } else if (text) {
          select([
            session.commands.create('text', {
              ...world({ x: 400, y: 300 }),
              text,
              fill: 'none',
              borderStyle: 'none',
              width: 320,
              height: 240
            })
          ])
        }
      } catch (error) {
        set('status', `Paste failed: ${String(error)}`)
      }
    },

    group() {
      run(() => select([session.commands.group(state.selected)]))
    },

    ungroup() {
      const id = state.selected[0]

      if (id) {
        run(() => select(session.commands.ungroup(id)))
      }
    },

    duplicate() {
      controller.copy()
      controller.paste()
    },

    dispose() {
      controller.cancel()
      listeners.clear()
    }
  }

  return controller
}

export type BoardController = ReturnType<typeof createBoardController>
