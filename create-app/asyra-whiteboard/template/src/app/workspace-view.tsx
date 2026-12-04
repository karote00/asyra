import { TextEditor } from './text-editor'
import { Inspector } from './inspector'
import { DocumentTitle } from './document-title'
import { SaveIndicator } from './save-indicator'
import { IconButton, type IconName } from './icons'
import { DrawingPreview } from './drawing-preview'
import { ObjectCount } from './object-count'
import { formatZoom } from './viewport'
import type { RoomSession } from '../collaboration/provider'
import { SharedStatus, PeerCursors } from './shared-session'
import { DocumentMenu } from './document-menu'
import { TransformHandles } from './transform-handles'
import {
  useSyncExternalStore,
  useLayoutEffect,
  useRef,
  type PointerEvent
} from 'react'
import { TOOL_SHORTCUTS } from '../config/shortcuts'
import type { createSession } from '../init/session'
import type { WorkspaceViewOptions } from './presentation'
import { TOOL_IDS, type BoardController, type Tool } from '../controllers/board'
import { useView } from './hooks'
import './styles.css'
type Session = ReturnType<typeof createSession>
const hints = (
  import.meta as ImportMeta & {
    editorHints?: {
      snapshot(): number
      read(id: string): string | undefined
      subscribe(fn: () => void): () => void
    }
  }
).editorHints

const initial = () => 0

const noHints = () => () => undefined

const tools: Record<Tool, readonly [string, IconName]> = {
  select: ['Select', 'select'],
  hand: ['Pan', 'hand'],
  rectangle: ['Rectangle', 'rectangle'],
  ellipse: ['Ellipse', 'ellipse'],
  note: ['Sticky note', 'note'],
  text: ['Text', 'text'],
  draw: ['Draw', 'draw'],
  arrow: ['Arrow', 'arrow'],
  frame: ['Frame', 'frame']
}

function Toolbar({
  controller,
  readOnly,
  order = TOOL_IDS
}: {
  controller: BoardController
  order?: readonly Tool[]
  readOnly: boolean
}) {
  useSyncExternalStore(hints?.subscribe ?? noHints, hints?.snapshot ?? initial)
  const current = useView(controller, 'tool')
  const strip = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const container = strip.current
    const button = container?.querySelector('[aria-pressed="true"]')

    if (!container || !button) {
      return
    }

    const viewport = container.getBoundingClientRect()
    const target = button.getBoundingClientRect()

    // Reveal the active tool without scrolling an embedded editor's host page.
    if (target.left < viewport.left) {
      container.scrollLeft -= viewport.left - target.left
    } else if (target.right > viewport.right) {
      container.scrollLeft += target.right - viewport.right
    }
  }, [current, order])

  return (
    <nav
      ref={strip}
      aria-label="Drawing tools"
      className="pointer-events-auto flex w-fit max-w-full touch-pan-x items-center gap-0.5 overflow-x-auto rounded-xl border border-slate-200/80 bg-white p-1.5 max-md:gap-0 max-md:p-1 shadow-lg shadow-slate-900/5"
    >
      {order.map((tool) => {
        const shortcut = hints?.read(tool) ?? TOOL_SHORTCUTS[tool]
        const [label, icon] = tools[tool]

        return (
          <IconButton
            key={tool}
            label={label}
            icon={icon}
            shortcut={shortcut}
            aria-keyshortcuts={shortcut.toLowerCase()}
            tooltipAlign={tool === 'select' ? 'start' : 'end'}
            disabled={readOnly && tool !== 'select' && tool !== 'hand'}
            aria-pressed={current === tool}
            onClick={() => controller.tool(tool)}
            className="max-md:h-8 max-md:w-8"
          />
        )
      })}
    </nav>
  )
}

function Status({ controller }: { controller: BoardController }) {
  const status = useView(controller, 'status')

  if (status === 'Ready') {
    return null
  }

  if (status === 'Copied' || status === 'Cut') {
    return (
      <span role="status" className="text-[11px] text-slate-500">
        {status}
      </span>
    )
  }

  return (
    <span
      role="status"
      className="relative block max-w-44 whitespace-normal break-words rounded-lg border border-slate-200 bg-white p-2 pr-10 text-left text-[11px] leading-4 text-slate-700 shadow-sm"
    >
      {status}
      <IconButton
        label="Dismiss status"
        icon="close"
        size="compact"
        tooltipAlign="end"
        className="absolute right-1 top-1"
        onClick={controller.dismissStatus}
      />
    </span>
  )
}

function Zoom({ controller }: { controller: BoardController }) {
  const zoom = useView(controller, 'zoom')

  return (
    <nav
      aria-label="Zoom controls"
      className="pointer-events-auto flex w-fit items-center rounded-xl border border-slate-200/80 bg-white p-1 shadow-sm"
    >
      <IconButton
        label="Zoom out"
        shortcut="-"
        aria-keyshortcuts="-"
        icon="minus"
        onClick={() => controller.zoomOut()}
        size="compact"
      />
      <span className="w-11 text-center text-[11px] tabular-nums text-slate-600">
        {formatZoom(zoom)}
      </span>
      <IconButton
        label="Zoom in"
        shortcut="+"
        aria-keyshortcuts="+"
        icon="plus"
        onClick={() => controller.zoomIn()}
        size="compact"
      />
      <IconButton
        tooltipAlign="end"
        label="Reset zoom"
        shortcut="0"
        aria-keyshortcuts="0"
        icon="reset"
        onClick={() => controller.zoomReset()}
        size="compact"
        className="border-l border-slate-100 rounded-l-none"
      />
    </nav>
  )
}

export interface WorkspaceRuntime {
  session: Session
  controller: BoardController
  room?: RoomSession
}

export function WorkspaceView({
  runtime,
  options = {}
}: {
  runtime: WorkspaceRuntime
  options?: WorkspaceViewOptions
}) {
  const canvas = useRef<HTMLDivElement>(null)
  const interaction = useRef<HTMLDivElement>(null)
  const panning = useView(runtime.controller, 'panning')

  useLayoutEffect(() => {
    // The interactive surface sits above the engine canvas; Core owns its input.
    if (interaction.current) {
      runtime.session.core.setupInputSystem(interaction.current)
    }
  }, [runtime.session])

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()

    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  return (
    <main className="relative h-full w-full overflow-hidden text-slate-800">
      <div
        ref={interaction}
        className="absolute inset-0"
        onPointerDown={(event) => {
          const target = (event.target as HTMLElement).closest<HTMLElement>(
            '[data-board-pointer]'
          )

          if (target) {
            const capture =
              target.dataset.boardPointer === 'segment'
                ? canvas.current
                : target

            if (target.dataset.boardPointer !== 'segment' || !panning) {
              capture?.focus({ preventScroll: true })
            }

            capture?.setPointerCapture(event.pointerId)
          }
        }}
      >
        <div
          ref={canvas}
          role="application"
          aria-label="Whiteboard canvas"
          aria-keyshortcuts="Shift+1"
          tabIndex={0}
          className="absolute inset-0 touch-none"
          style={{ cursor: panning ? 'grab' : undefined }}
          data-editor-surface=""
          data-board-pointer="canvas"
          onPointerMove={(e) =>
            runtime.room?.cursor(runtime.controller.world(point(e)))
          }
        />
        <TransformHandles {...runtime} />
        {runtime.room && (
          <PeerCursors room={runtime.room} controller={runtime.controller} />
        )}
        <DrawingPreview controller={runtime.controller} />
        <TextEditor session={runtime.session} controller={runtime.controller} />
      </div>
      {!options.hideUI && (
        <header
          data-viewport-inset="top"
          className={`pointer-events-none absolute inset-x-3 top-3 z-40 flex items-start justify-between gap-2 md:inset-x-4 md:top-4 ${options.inspector !== false ? 'max-md:pr-14' : ''}`}
        >
          <div className="pointer-events-auto flex min-w-0 items-center gap-1 rounded-xl border border-slate-200/80 bg-white px-2 py-1.5 shadow-sm">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-semibold text-white"
            >
              A
            </span>
            {runtime ? (
              <DocumentTitle session={runtime.session} />
            ) : (
              <h1 className="text-xs">Asyra Whiteboard</h1>
            )}
            {!runtime.room && (
              <SaveIndicator session={runtime.session} returnFocus={canvas} />
            )}
          </div>
          {runtime && (
            <div className="pointer-events-auto flex flex-col items-end gap-1">
              <div className="max-w-44 text-right text-[10px]">
                {runtime.room && <SharedStatus room={runtime.room} />}
                <Status controller={runtime.controller} />
              </div>
            </div>
          )}
        </header>
      )}
      {runtime && (
        <>
          {!options.hideUI && <ObjectCount session={runtime.session} />}
          {!options.hideUI && (
            <footer
              aria-label="Canvas controls"
              data-viewport-inset="bottom"
              className="pointer-events-none absolute inset-x-3 bottom-3 z-30 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 md:inset-x-4 md:bottom-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
            >
              <div className="min-w-0 max-w-full justify-self-start md:col-start-2">
                {options.toolbar !== false && (
                  <Toolbar
                    order={options.tools}
                    controller={runtime.controller}
                    readOnly={runtime.session.readOnly}
                  />
                )}
              </div>
              <div className="col-start-2 row-start-1 justify-self-end md:col-start-3">
                <Zoom controller={runtime.controller} />
              </div>
            </footer>
          )}
          {!options.hideUI && (
            <div
              role="toolbar"
              aria-label="Board actions"
              data-viewport-inset="top"
              className="absolute left-3 top-[76px] z-30 flex items-center gap-0.5 rounded-xl border border-slate-200/80 bg-white p-1 text-xs shadow-sm md:left-4 md:top-[84px]"
            >
              <IconButton
                tooltipSide="bottom"
                tooltipAlign="start"
                label="Undo"
                icon="undo"
                disabled={runtime.session.readOnly}
                onClick={() => void runtime.controller.undo()}
              />
              <IconButton
                tooltipSide="bottom"
                label="Redo"
                icon="redo"
                disabled={runtime.session.readOnly}
                onClick={() => void runtime.controller.redo()}
              />
              {options.documentActions !== false && (
                <>
                  <span
                    aria-hidden="true"
                    className="mx-1 my-1 w-px self-stretch bg-slate-200"
                  />
                  <DocumentMenu {...runtime} embedded={options.embedded} />
                </>
              )}
            </div>
          )}
          {!options.hideUI && options.inspector !== false && (
            <Inspector {...runtime} sections={options.inspectorSections} />
          )}
        </>
      )}
    </main>
  )
}
