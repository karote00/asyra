import { movementTargets, moved } from '../common-apis/movement'
import { createTextEditing, type TextDraft } from '../common-apis/text-edit'
import { createBoardView } from '../projections/board-view'
import { calculateZoomToCenter, type Rect } from '@asyra/utils'
import { zoomFit } from '../common-apis/viewport'
import { boardGestures, MAX_ZOOM } from '../config/navigation'
import type { ResizeHandle } from '../domain/transform'
import type { ClipboardNode } from '../common-apis/board'
import type { createSession } from '../init/session'
import type { ConnectionSide } from '../domain/connections'
import type { BoardValues, Point } from '../domain/model'
import { createInteractionOperations } from '../common-apis/interaction'
import { registerBoardTasks } from '../features/tasks'
import { registerBoardInteraction } from '../features/interaction'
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
  panning: boolean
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
  draft: TextDraft | null
}

export function createBoardController(
  session: ReturnType<typeof createSession>,
  viewport: () => Rect | null = () => {
    const bounds = session.core.getCanvasBounds()

    return bounds
      ? { x: 0, y: 0, width: bounds.width, height: bounds.height }
      : null
  }
) {
  const view = createBoardView(session.core)
  const { get, set, subscribe } = view
  let clipboard: ClipboardNode[] = []
  let disposed = false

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

  const textEditing = createTextEditing(session, (draft) => set('draft', draft))

  const operations = createInteractionOperations(session, view)
  const { world, camera } = operations
  const interaction = registerBoardInteraction(session.core, operations)
  const transfer = registerBoardTasks(session, world)

  const select = (ids: readonly string[]) => {
    session.commands.select(ids)
  }

  const controller = {
    get,
    subscribe,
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

      if (get('draft') && !textEditing.finish()) {
        return
      }

      if (interaction.active()) {
        return controller.cancel().then(() => set('tool', tool))
      }

      set('tool', tool)
    },

    dismissStatus() {
      set('status', 'Ready')
    },

    style(patch: Partial<BoardValues>) {
      return run(() => session.commands.update(get('selected'), patch))
    },

    setFillVisibility(visible: boolean) {
      return run(() =>
        session.commands.setFillVisibility(get('selected'), visible)
      )
    },

    pan(dx: number, dy: number) {
      camera({ x: get('camera').x + dx, y: get('camera').y + dy })
    },

    zoom(scale: number, anchor?: Point) {
      if (!Number.isFinite(scale) || scale <= 0) {
        return
      }

      const bounds = session.core.getCanvasBounds()

      const center =
        anchor ??
        (bounds ? { x: bounds.width / 2, y: bounds.height / 2 } : undefined)

      if (!center) {
        return
      }

      const next = Math.min(MAX_ZOOM, scale)
      const { position } = calculateZoomToCenter({
        currentScale: get('zoom'),
        currentPosition: get('camera'),
        nextScale: next,
        center
      })

      if (Number.isFinite(position.x) && Number.isFinite(position.y)) {
        camera({ ...position }, next)
      }
    },

    setPanning: (active: boolean) => set('panning', active),

    zoomIn: () => controller.zoom(get('zoom') * 1.2),

    zoomOut: () => controller.zoom(get('zoom') / 1.2),

    zoomReset: () => controller.zoom(1),

    editSelected: () => {
      if (get('selected').length === 1) {
        controller.edit()
      }
    },

    bringToFront: () => controller.order('front'),

    sendToBack: () => controller.order('back'),

    zoomFit: () => run(() => zoomFit(session, viewport())),

    zoomSelection: () =>
      run(() => zoomFit(session, viewport(), get('selected'))),

    begin: (screen: Point, shift = false, pan = false, clickCount = 1) =>
      interaction.start({
        kind: 'canvas',
        screen,
        shift,
        pan: pan || get('panning'),
        clickCount
      }),

    beginConnection: (side: ConnectionSide, screen: Point) =>
      interaction.start({ kind: 'connect', side, screen }),

    beginSegment: (segment: number, screen: Point) =>
      interaction.start({ kind: 'segment', segment, screen }),

    beginLabel: (screen: Point) => interaction.start({ kind: 'label', screen }),

    beginEndpoint: (kind: 'start' | 'end') =>
      interaction.start({ kind, screen: { x: 0, y: 0 } }),

    beginTransform: (
      kind: 'resize' | 'rotate',
      screen: Point,
      handle: ResizeHandle = 'se'
    ) => interaction.start({ kind, screen, handle }),

    move: (screen: Point, shift = false) =>
      interaction.update({ kind: 'canvas', screen, shift }),

    end: (screen: Point, shift = false) =>
      interaction.end({ kind: 'canvas', screen, shift }),

    async escape() {
      if (interaction.active() || get('draft')) {
        await controller.cancel()

        return
      }

      select([])
    },

    cancelInteraction: () => interaction.cancel(),

    cancel() {
      textEditing.cancel()

      return interaction.cancel()
    },

    edit(screen?: Point) {
      if (session.readOnly) {
        return
      }

      const node = screen
        ? operations.textTarget(screen)
        : session.projection.get(get('selected')[0] ?? '')

      if (node && node.kind !== 'group') {
        select([node.id])
        textEditing.begin(node.id)
      }
    },

    draft: textEditing.update,

    commitText: textEditing.finish,

    remove() {
      run(() => session.commands.remove(get('selected')))
    },

    async undo() {
      textEditing.cancel()
      try {
        await session.undo()
      } catch (e) {
        set('status', String(e))
      }
    },

    async redo() {
      textEditing.cancel()
      try {
        await session.redo()
      } catch (e) {
        set('status', String(e))
      }
    },

    copy() {
      run(() => {
        clipboard = session.commands.copy(get('selected'))
      })
    },

    paste() {
      run(() =>
        session.commands.selectResult(() => session.commands.paste(clipboard))
      )
    },

    selectAll() {
      select(session.projection.getIds())
    },

    nudge(dx: number, dy: number) {
      run(() =>
        session.commands.move(
          movementTargets(
            session.core,
            session.projection,
            get('selected')
          ).map((target) => ({
            id: target.id,
            ...moved(target, dx, dy, 'nudge')
          }))
        )
      )
    },

    align(
      alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
    ) {
      run(() => session.commands.align(get('selected'), alignment))
    },

    order(direction: 'front' | 'back') {
      run(() => session.commands.order(get('selected'), direction))
    },

    async copyToClipboard() {
      if (!get('selected').length) {
        return
      }

      try {
        await transfer({ kind: 'copy' })
        set('status', 'Copied')
      } catch (error) {
        if (!disposed) {
          set('status', `Copy failed: ${String(error)}`)
        }
      }
    },

    async cutToClipboard() {
      if (session.readOnly || !get('selected').length) {
        return
      }

      try {
        await transfer({ kind: 'cut' })
        set('status', 'Cut')
      } catch (error) {
        if (!disposed) {
          set('status', `Cut failed: ${String(error)}`)
        }
      }
    },

    async pasteFromClipboard() {
      try {
        await transfer({ kind: 'paste' })
      } catch (error) {
        if (!disposed) {
          set('status', `Paste failed: ${String(error)}`)
        }
      }
    },

    async insertImage(file: Blob) {
      const id = await transfer({ kind: 'image', file })

      if (!id) {
        throw new Error('Image insertion did not complete')
      }

      return id
    },

    group() {
      run(() =>
        session.commands.selectResult(() => [
          session.commands.group(get('selected'))
        ])
      )
    },

    ungroup() {
      const id = get('selected')[0]

      if (id) {
        run(() =>
          session.commands.selectResult(() => session.commands.ungroup(id))
        )
      }
    },

    duplicate() {
      controller.copy()
      controller.paste()
    },

    async dispose() {
      if (disposed) {
        return
      }

      if (interaction.active()) {
        await interaction.cancel()
      }

      release()
    }
  }

  const releaseGestures = session.core.registerInputKeyCombinations(
    boardGestures(session.core, controller)
  )

  function release() {
    if (disposed) {
      return
    }

    releaseGestures()
    textEditing.cancel()
    disposed = true
    view.dispose()
  }

  session.core.registerRuntimeCleanup('board-controller', release)
  const guarded = new Proxy(controller, {
    get(target, key: keyof typeof controller) {
      const method = target[key]

      return typeof method === 'function' && key !== 'dispose'
        ? (...args: unknown[]) => {
            if (disposed) {
              throw new Error('Board is disposed')
            }

            return (method as (...args: unknown[]) => unknown)(...args)
          }
        : method
    }
  })

  return guarded
}

export type BoardController = ReturnType<typeof createBoardController>
