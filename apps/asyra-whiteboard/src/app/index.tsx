import { Inspector } from './inspector'
import { DocumentTitle } from './document-title'
import { IconButton, type IconName } from './icons'
import { DrawingPreview } from './drawing-preview'
import { ObjectNavigation } from './object-navigation'
import { openDocument } from '../init/open-document'
import type { RoomSession } from '../collaboration/provider'
import { SharedStatus, PeerCursors } from './shared-session'
import { DocumentMenu } from './document-menu'
import { TransformHandles } from './transform-handles'
import { useSyncExternalStore } from 'react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { createSession } from '../init/session'
import { waitForCore } from '../init/core-context'
import {
  createBoardController,
  type BoardController,
  type Tool
} from '../controllers/board'
import { useView } from './hooks'
import './styles.css'
type Session = ReturnType<typeof createSession>
const tools: readonly [Tool, string, IconName][] = [
  ['select', 'Select', 'select'],
  ['hand', 'Pan', 'hand'],
  ['rectangle', 'Rectangle', 'rectangle'],
  ['ellipse', 'Ellipse', 'ellipse'],
  ['note', 'Sticky note', 'note'],
  ['text', 'Text', 'text'],
  ['draw', 'Draw', 'draw'],
  ['arrow', 'Arrow', 'arrow'],
  ['frame', 'Frame', 'frame']
]

function Toolbar({
  controller,
  readOnly
}: {
  controller: BoardController
  readOnly: boolean
}) {
  const current = useView(controller, 'tool')

  return (
    <nav
      aria-label="Drawing tools"
      className="pointer-events-auto flex w-fit items-center gap-0.5 rounded-xl border border-slate-200/80 bg-white p-1.5 max-sm:gap-0 max-sm:p-0.5 shadow-lg shadow-slate-900/5"
    >
      {tools.map(([tool, label, icon]) => (
        <IconButton
          key={tool}
          label={label}
          icon={icon}
          tooltipAlign={tool === 'select' ? 'start' : 'end'}
          disabled={readOnly && tool !== 'select' && tool !== 'hand'}
          aria-pressed={current === tool}
          onClick={() => controller.tool(tool)}
          className="max-sm:h-8 max-sm:w-8"
        />
      ))}
    </nav>
  )
}

function Status({ controller }: { controller: BoardController }) {
  const status = useView(controller, 'status')

  if (status === 'Ready') {
    return null
  }

  return (
    <span
      role="status"
      className="block max-w-44 truncate text-[10px] text-slate-500"
    >
      {status}
    </span>
  )
}

function SaveIndicator({ session }: { session: Session }) {
  const status = useSyncExternalStore(
    session.saveStatus.subscribe,
    session.saveStatus.get
  )

  return (
    <button
      onClick={() => void session.retrySaving()}
      aria-label="Retry saving"
      className="text-[10px] text-slate-500"
    >
      {status}
    </button>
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
        icon="minus"
        onClick={() => controller.zoom(zoom / 1.2)}
        size="compact"
      />
      <span className="w-11 text-center text-[11px] tabular-nums text-slate-600">
        {Math.round(zoom * 100)}%
      </span>
      <IconButton
        label="Zoom in"
        icon="plus"
        onClick={() => controller.zoom(zoom * 1.2)}
        size="compact"
      />
      <IconButton
        tooltipAlign="end"
        label="Reset zoom"
        icon="reset"
        onClick={() => controller.zoom(1)}
        size="compact"
        className="border-l border-slate-100 rounded-l-none"
      />
    </nav>
  )
}

function TextDraft({ controller }: { controller: BoardController }) {
  const draft = useView(controller, 'draft')

  if (!draft) {
    return null
  }

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/10">
      <section className="grid w-96 gap-3 rounded-2xl bg-white p-5 shadow-xl">
        <label htmlFor="text-draft" className="font-semibold">
          Edit text
        </label>
        <textarea
          id="text-draft"
          autoFocus
          value={draft.text}
          onChange={(e) => controller.draft(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) {
              return
            }

            if (e.key === 'Escape') {
              controller.cancel()
            }

            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              controller.commitText()
            }
          }}
          className="h-40 rounded-lg border border-slate-200 p-3"
        />
        <div className="flex justify-end gap-3">
          <button onClick={() => controller.cancel()}>Cancel</button>
          <button
            onClick={() => controller.commitText()}
            className="rounded-lg bg-blue-600 px-4 py-2 text-white"
          >
            Apply
          </button>
        </div>
      </section>
    </div>
  )
}

export default function App() {
  const host = useRef<HTMLDivElement>(null)
  const [runtime, setRuntime] = useState<{
    session: Session
    controller: BoardController
    room?: RoomSession
  } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let disposed = false
    let session: Session | undefined
    let controller: BoardController | undefined
    let resize: ResizeObserver | undefined
    let room: RoomSession | undefined

    void waitForCore()
      .then(async () => {
        if (disposed || !host.current) {
          return
        }

        const opened = await openDocument(new URL(location.href))

        if (disposed) {
          await opened.cancel()

          return
        }

        session = createSession(opened.options)
        await session.start(host.current)
        if (disposed) {
          await session.dispose()

          return
        }

        room = opened.activate(session)
        controller = createBoardController(session)
        const active = session

        resize = new ResizeObserver(() => {
          if (host.current) {
            active.core.resizeRenderer(
              host.current.clientWidth,
              host.current.clientHeight
            )
          }
        })
        resize.observe(host.current)
        setRuntime({ session, controller, room })
      })
      .catch((e) => setError(String(e)))

    return () => {
      disposed = true
      resize?.disconnect()
      controller?.dispose()
      void (async () => {
        await room?.dispose()
        await session?.dispose()
      })().catch((error) => setError(String(error)))
    }
  }, [])
  useEffect(() => {
    if (!runtime) {
      return
    }

    function key(e: KeyboardEvent) {
      if (
        e.isComposing ||
        (e.target as HTMLElement).matches('input,textarea,select')
      ) {
        return
      }

      const c = runtime?.controller

      if (!c) {
        return
      }

      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()

      if (mod && key === 'a') {
        e.preventDefault()
        c.selectAll()
      } else if (
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1

        const direction = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step]
        }[e.key]

        if (direction) {
          c.nudge(direction[0], direction[1])
        }
      } else if (mod && key === 'z') {
        e.preventDefault()
        void (e.shiftKey ? c.redo() : c.undo())
      } else if (mod && key === 'c') {
        e.preventDefault()
        void c.copyToClipboard()
      } else if (mod && key === 'v') {
        e.preventDefault()
        void c.pasteFromClipboard()
      } else if (mod && key === 'g') {
        e.preventDefault()
        if (e.shiftKey) {
          c.ungroup()
        } else {
          c.group()
        }
      } else if (mod && key === 'd') {
        e.preventDefault()
        c.duplicate()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        c.remove()
      } else if (e.key === 'Escape') {
        c.cancel()
      } else if (key === 'v') {
        c.tool('select')
      } else if (e.key === 'r') {
        c.tool('rectangle')
      } else if (e.key === 'n') {
        c.tool('note')
      } else if (e.key === 't') {
        c.tool('text')
      }
    }

    window.addEventListener('keydown', key)

    return () => window.removeEventListener('keydown', key)
  }, [runtime])

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()

    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-slate-50 text-slate-800">
      <div ref={host} className="absolute inset-0" />
      <div
        role="application"
        aria-label="Whiteboard canvas"
        tabIndex={0}
        className="absolute inset-0 touch-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          runtime?.controller.begin(point(e), e.shiftKey, e.button === 1)
        }}
        onPointerMove={(e) => {
          runtime?.controller.move(point(e))
          runtime?.room?.cursor(runtime.controller.world(point(e)))
        }}
        onPointerUp={(e) => runtime?.controller.end(point(e))}
        onLostPointerCapture={() => runtime?.controller.cancel()}
        onPointerCancel={() => runtime?.controller.cancel()}
        onDoubleClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()

          runtime?.controller.edit({
            x: e.clientX - r.left,
            y: e.clientY - r.top
          })
        }}
        onWheel={(e) => {
          const r = e.currentTarget.getBoundingClientRect()

          if (runtime) {
            runtime.controller.zoom(
              runtime.controller.get('zoom') * Math.exp(-e.deltaY * 0.001),
              { x: e.clientX - r.left, y: e.clientY - r.top }
            )
          }
        }}
      />
      <header className="pointer-events-none absolute inset-x-3 top-3 z-30 flex items-start justify-between gap-2 md:inset-x-4 md:top-4">
        <div className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 shadow-sm">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-sm font-semibold text-white"
          >
            A
          </span>
          {runtime ? (
            <DocumentTitle session={runtime.session} />
          ) : (
            <h1 className="text-xs">Asyra Whiteboard</h1>
          )}
        </div>
        {runtime && (
          <div className="pointer-events-auto flex flex-col items-end gap-1">
            <div className="flex rounded-xl border border-slate-200/80 bg-white p-1 shadow-sm">
              <IconButton
                tooltipSide="bottom"
                label="Undo"
                icon="undo"
                disabled={runtime.session.readOnly}
                onClick={() => void runtime.controller.undo()}
              />
              <IconButton
                tooltipSide="bottom"
                tooltipAlign="end"
                label="Redo"
                icon="redo"
                disabled={runtime.session.readOnly}
                onClick={() => void runtime.controller.redo()}
              />
            </div>
            <div className="max-w-44 text-right text-[10px]">
              {runtime.room ? (
                <SharedStatus room={runtime.room} />
              ) : (
                <SaveIndicator session={runtime.session} />
              )}
              <Status controller={runtime.controller} />
            </div>
          </div>
        )}
      </header>
      {runtime && (
        <>
          <footer
            aria-label="Canvas controls"
            className="pointer-events-none absolute inset-x-3 bottom-3 z-30 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 md:inset-x-4 md:bottom-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
          >
            <div className="min-w-0 w-full max-w-48 justify-self-start">
              <ObjectNavigation {...runtime} />
            </div>
            <div className="col-span-2 row-start-2 justify-self-center md:col-span-1 md:col-start-2 md:row-start-1">
              <Toolbar
                controller={runtime.controller}
                readOnly={runtime.session.readOnly}
              />
            </div>
            <div className="col-start-2 row-start-1 justify-self-end md:col-start-3">
              <Zoom controller={runtime.controller} />
            </div>
          </footer>
          {!runtime.session.readOnly && <TransformHandles {...runtime} />}
          {runtime.room && (
            <PeerCursors room={runtime.room} controller={runtime.controller} />
          )}
          <DocumentMenu {...runtime} />
          <DrawingPreview controller={runtime.controller} />
          <Inspector {...runtime} />
          <TextDraft controller={runtime.controller} />
        </>
      )}
      {error && (
        <p
          role="alert"
          className="absolute left-5 top-24 rounded-xl bg-red-50 p-4 text-red-700"
        >
          {error}
        </p>
      )}
    </main>
  )
}
