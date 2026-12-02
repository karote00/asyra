import { createTextEditing, type TextDraft } from '../common-apis/text-edit'
import { PREVIEW_PROPERTY } from '../config/system-properties'
import {
  SharedDataChannelNames,
  calculateZoomToCenter,
  type SelectionChange,
  type Rect
} from '@asyra/utils'
import { zoomFit } from '../common-apis/viewport'
import { MAX_ZOOM } from '../config/navigation'
import type { ResizeHandle } from '../domain/transform'
import type { ClipboardNode } from '../common-apis/board'
import { PresetSystemPropertyKeys, SelectionChannels } from '@asyra/preset'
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
  let state: ViewState = {
    tool: 'select',
    panning: false,
    selected: session.core.getSelectedElementIds(),
    zoom:
      session.core.getSystemProperty<number>(PresetSystemPropertyKeys.ZOOM) ??
      1,
    camera: session.core.getSystemProperty<Point>(
      PresetSystemPropertyKeys.VIEWPORT_POSITION
    ) ?? { x: 0, y: 0 },
    status: 'Ready',
    draft: null,
    preview:
      session.core.getSystemProperty<ViewState['preview']>(PREVIEW_PROPERTY) ??
      null
  }
  const listeners = new Map<keyof ViewState, Set<() => void>>()
  let clipboard: ClipboardNode[] = []
  let disposed = false

  function publish<K extends keyof ViewState>(key: K, value: ViewState[K]) {
    state = { ...state, [key]: value }
    listeners.get(key)?.forEach((fn) => fn())
  }

  function set<K extends keyof ViewState>(key: K, value: ViewState[K]) {
    if (key === 'preview') {
      session.core.setSystemProperty(PREVIEW_PROPERTY, value)
    } else {
      publish(key, value)
    }
  }

  const previewSubscription = session.core
    .getSystemPropertyObservable<ViewState['preview']>(PREVIEW_PROPERTY)
    ?.subscribe((preview) => {
      if (preview !== state.preview) {
        publish('preview', preview)
      }
    })

  function observeSelection(ids = session.core.getSelectedElementIds()) {
    const selected = ids.filter((id) => session.core.getElementData(id))

    if (
      selected.length !== state.selected.length ||
      selected.some((id, index) => id !== state.selected[index])
    ) {
      set('selected', selected)
    }
  }

  const releaseSelection = session.core.observeSharedDataChannel(
    SharedDataChannelNames.SELECTION,
    (value) => {
      const change = value as SelectionChange

      if (change.selectionType === SelectionChannels.ELEMENT) {
        observeSelection(change.after)
      }
    }
  )
  const releaseMembership = session.projection.subscribeIds(() =>
    observeSelection()
  )
  const releasePublication = session.core.subscribeToSharedPublication(
    (publication) => {
      if (
        publication.slices.some((slice) =>
          slice.batches.some(
            (batch) => batch.channel === SharedDataChannelNames.SELECTION
          )
        )
      ) {
        observeSelection()
      }
    }
  )
  const zoomSubscription = session.core
    .getSystemPropertyObservable<number>(PresetSystemPropertyKeys.ZOOM)
    ?.subscribe((zoom) => {
      if (zoom !== state.zoom) {
        set('zoom', zoom)
      }
    })
  const cameraSubscription = session.core
    .getSystemPropertyObservable<Point>(
      PresetSystemPropertyKeys.VIEWPORT_POSITION
    )
    ?.subscribe((camera) => {
      if (camera.x !== state.camera.x || camera.y !== state.camera.y) {
        set('camera', camera)
      }
    })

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

  const operations = createInteractionOperations(session, {
    get: (key) => state[key],

    set
  })
  const { world, moved, camera } = operations
  const interaction = registerBoardInteraction(session.core, operations)
  const transfer = registerBoardTasks(session, world)

  const select = (ids: readonly string[]) => {
    session.commands.select(ids)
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

      if (state.draft && !textEditing.finish()) {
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
      return run(() => session.commands.update(state.selected, patch))
    },

    setFillVisibility(visible: boolean) {
      return run(() =>
        session.commands.setFillVisibility(state.selected, visible)
      )
    },

    pan(dx: number, dy: number) {
      camera({ x: state.camera.x + dx, y: state.camera.y + dy })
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
        currentScale: state.zoom,
        currentPosition: state.camera,
        nextScale: next,
        center
      })

      if (Number.isFinite(position.x) && Number.isFinite(position.y)) {
        camera({ ...position }, next)
      }
    },

    setPanning: (active: boolean) => set('panning', active),

    zoomIn: () => controller.zoom(state.zoom * 1.2),

    zoomOut: () => controller.zoom(state.zoom / 1.2),

    zoomReset: () => controller.zoom(1),

    editSelected: () => {
      if (state.selected.length === 1) {
        controller.edit()
      }
    },

    bringToFront: () => controller.order('front'),

    sendToBack: () => controller.order('back'),

    zoomFit: () => run(() => zoomFit(session, viewport())),

    zoomSelection: () =>
      run(() => zoomFit(session, viewport(), state.selected)),

    begin: (screen: Point, shift = false, pan = false, clickCount = 1) =>
      interaction.start({
        kind: 'canvas',
        screen,
        shift,
        pan: pan || state.panning,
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
      if (interaction.active() || state.draft) {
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
        : session.projection.get(state.selected[0] ?? '')

      if (node && node.kind !== 'group') {
        select([node.id])
        textEditing.begin(node.id)
      }
    },

    draft: textEditing.update,

    commitText: textEditing.finish,

    remove() {
      run(() =>
        session.commands.selectResult(() => {
          session.commands.remove(state.selected)

          return []
        })
      )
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
        clipboard = session.commands.copy(state.selected)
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
      if (!state.selected.length) {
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
      if (session.readOnly || !state.selected.length) {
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
          session.commands.group(state.selected)
        ])
      )
    },

    ungroup() {
      const id = state.selected[0]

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

  function release() {
    if (disposed) {
      return
    }

    textEditing.cancel()
    disposed = true
    releaseSelection()
    releasePublication()
    releaseMembership()
    previewSubscription?.unsubscribe()
    zoomSubscription?.unsubscribe()
    cameraSubscription?.unsubscribe()
    listeners.clear()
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
