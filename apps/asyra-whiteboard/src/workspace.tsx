import { createRoot, type Root } from 'react-dom/client'
import { createSession } from './init/session'
import { waitForCore } from './init/core-context'
import { createBoardController } from './controllers/board'
import { registerBoardNavigation } from './features/navigation'
import { registerBoardShortcuts } from './features/shortcuts'
import type { RoomSession } from './collaboration/provider'
import {
  WorkspaceView,
  validatePresentation,
  type WorkspaceRuntime,
  type WorkspaceViewOptions
} from './app/workspace-view'

const occupied = new WeakSet<HTMLElement>()

export interface OpenedWorkspace {
  options: Parameters<typeof createSession>[0]
  activate(session: ReturnType<typeof createSession>): RoomSession | undefined
  cancel(): Promise<void>
}

export interface WorkspaceMountOptions {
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

  validatePresentation(options.presentation)
  occupied.add(container)
  let opened: OpenedWorkspace | undefined
  let session: ReturnType<typeof createSession> | undefined
  let runtime: WorkspaceRuntime | undefined
  let resize: ResizeObserver | undefined
  let root: Root | undefined
  let closing: Promise<void> | undefined
  let releaseShortcuts: (() => void) | undefined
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
      releaseNavigation?.()
      runtime?.controller.dispose()
      await Promise.resolve()
      root?.unmount()
      try {
        try {
          await runtime?.room?.dispose()
        } finally {
          if (session) {
            await session.dispose()
          } else {
            await opened?.cancel()
          }
        }
      } finally {
        frame.remove()
        occupied.delete(container)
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
      controller: createBoardController(session)
    }
    releaseShortcuts = registerBoardShortcuts(
      session.core,
      runtime.controller,
      frame
    )
    releaseNavigation = registerBoardNavigation(
      session.core,
      runtime.controller,
      frame
    )
    await session.start(surface)
    options.signal?.throwIfAborted()
    runtime.room = opened.activate(session)
    const active = session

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

    render()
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
