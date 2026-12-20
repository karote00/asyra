import {
  validatePresentation,
  type WorkspaceViewOptions
} from './app/presentation'
import { createSelectionContourLayer } from './render-layers/selection-contours'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { createDrawingPreviewLayer } from './render-layers/drawing-preview'
import { createSession } from './init/session'
import { waitForCore } from './init/core-context'
import { createBoardController } from './controllers/board'
import { registerBoardPointer } from './features/pointer'
import { boardGestures } from './config/navigation'
import { registerBoardNavigation } from './features/navigation'
import { registerBoardShortcuts } from './features/shortcuts'
import { fitViewport } from './app/viewport'
import type { RoomSession } from './collaboration/provider'
import { WorkspaceView, type WorkspaceRuntime } from './app/workspace-view'

const occupied = new WeakSet<HTMLElement>()
let runtimeOccupied = false

export interface OpenedWorkspace {
  options: Parameters<typeof createSession>[0]
  activate(session: ReturnType<typeof createSession>): RoomSession | undefined
  cancel(): Promise<void>
}

export type MountSurface = (
  host: HTMLElement,
  start: (canvas: HTMLCanvasElement) => Promise<void>,
  dispose: () => Promise<void>
) => Promise<() => Promise<void>>

export interface WorkspaceMountOptions {
  mountSurface?: MountSurface
  open(): Promise<OpenedWorkspace>
  signal?: AbortSignal
  presentation?: WorkspaceViewOptions
}

/** The App and embedded distribution share this composition and teardown. */
export async function mountWorkspace(
  container: HTMLElement,
  options: WorkspaceMountOptions
) {
  if (!container?.isConnected || !container.ownerDocument?.defaultView) {
    throw new Error('Attach a visible board container before mounting')
  }

  if (occupied.has(container)) {
    throw new Error('This container already owns a board; await destroy first')
  }

  if (runtimeOccupied) {
    throw new Error('This runtime already owns a board; await destroy first')
  }

  validatePresentation(options.presentation)
  occupied.add(container)
  runtimeOccupied = true
  let opened: OpenedWorkspace | undefined
  let session: ReturnType<typeof createSession> | undefined
  let runtime: WorkspaceRuntime | undefined
  let releaseSurface: (() => Promise<void>) | undefined
  let resize: ResizeObserver | undefined
  let root: Root | undefined
  let closing: Promise<void> | undefined
  let releaseShortcuts: (() => void) | undefined
  let releasePointer: (() => void) | undefined
  let releaseGestures: (() => void) | undefined
  let releaseNavigation: (() => void) | undefined
  const surface = container.ownerDocument.createElement('div')
  const overlay = container.ownerDocument.createElement('div')
  const frame = container.ownerDocument.createElement('div')

  frame.style.cssText =
    'position:relative;width:100%;height:100%;overflow:hidden;background:#f8fafc'
  surface.style.cssText = 'position:absolute;inset:0'
  overlay.style.cssText = 'position:absolute;inset:0'
  frame.append(surface, overlay)
  container.append(frame)

  function destroy() {
    closing ??= (async () => {
      options.signal?.removeEventListener('abort', abort)
      resize?.disconnect()
      releaseShortcuts?.()
      releaseGestures?.()
      releaseNavigation?.()
      releasePointer?.()
      await Promise.resolve()
      try {
        root?.unmount()
      } finally {
        try {
          // Core owns collaboration quiescence and drains it with Features.
          if (releaseSurface) {
            await releaseSurface()
          } else if (session) {
            await session.dispose()
          } else {
            await opened?.cancel()
          }
        } finally {
          frame.remove()
          occupied.delete(container)
          runtimeOccupied = false
        }
      }
    })()

    return closing
  }

  function abort() {
    void destroy().catch(() => undefined)
  }

  try {
    options.signal?.throwIfAborted()
    await waitForCore()
    options.signal?.throwIfAborted()
    opened = await options.open()
    options.signal?.throwIfAborted()
    session = createSession(opened.options)
    runtime = {
      session,
      controller: createBoardController(session, () => fitViewport(frame))
    }
    session.core.unregisterRenderLayer('selection-overlay-layer')
    session.core.registerRenderLayer(
      createSelectionContourLayer(session.core, session.projection)
    )
    session.core.registerRenderLayer(
      createDrawingPreviewLayer(runtime.controller)
    )
    releasePointer = registerBoardPointer(
      session.core,
      runtime.controller,
      frame
    )
    releaseShortcuts = registerBoardShortcuts(
      session.core,
      runtime.controller,
      frame
    )
    releaseGestures = session.core.registerInputKeyCombinations(
      boardGestures(frame, runtime.controller)
    )
    releaseNavigation = registerBoardNavigation(
      session.core,
      runtime.controller,
      frame
    )
    const active = session

    if (options.mountSurface) {
      releaseSurface = await options.mountSurface(
        surface,
        active.start,
        active.dispose
      )
    } else {
      await active.start(surface)
    }

    options.signal?.throwIfAborted()
    runtime.room = opened.activate(session)
    if (runtime.room) {
      const room = runtime.room

      // Open/activation is already complete; Core now owns this active transport's retirement.
      session.core.registerCollaborationSession({
        prepare: () => undefined,

        activate: () => undefined,

        dispose: () => room.dispose()
      })
    }

    const updateSize = () => {
      if (container.clientWidth > 0 && container.clientHeight > 0) {
        active.core.resizeRenderer(
          container.clientWidth,
          container.clientHeight
        )
      }
    }

    resize = new ResizeObserver(updateSize)
    resize.observe(container)
    updateSize()
    const view = createRoot(overlay)
    const readyRuntime = runtime

    root = view
    let presentation = options.presentation

    const render = () =>
      view.render(
        <WorkspaceView runtime={readyRuntime} options={presentation} />
      )

    if (options.presentation?.embedded) {
      flushSync(render)
    } else {
      render()
    }

    options.signal?.addEventListener('abort', abort, { once: true })

    return {
      ...runtime,

      updatePresentation(next: WorkspaceViewOptions) {
        if (closing) {
          throw new Error('Board is disposed')
        }

        validatePresentation(next)
        presentation = next
        render()
      },

      destroy
    }
  } catch (error) {
    await destroy()
    throw error
  }
}

export { mountEmbedded } from './workspace/embedded'
export type { EmbeddedOptions, EmbeddedEditor } from './workspace/embedded'
export type { NodeDefinition } from './domain/extensions'
export type {
  BoardValues,
  BoardNode,
  NodeKind,
  NodeFields,
  FieldValue
} from './domain/model'
export type { PortableDocument } from './persistence/document'
export type { BoardJournal } from './persistence/journal'
export type { AssetRepository } from './assets/store'
export type { SharedPublication } from '@asyra/core'
