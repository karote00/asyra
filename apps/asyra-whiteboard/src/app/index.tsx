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
import { useView, useNode } from './hooks'
import type { BoardValues } from '../domain/model'
import './styles.css'
type Session = ReturnType<typeof createSession>
const tools: readonly [Tool, string, string][] = [
  ['select', 'Select', '↖'],
  ['hand', 'Pan', '✋'],
  ['rectangle', 'Rectangle', '□'],
  ['ellipse', 'Ellipse', '○'],
  ['note', 'Sticky note', '▧'],
  ['text', 'Text', 'T'],
  ['draw', 'Draw', '✎'],
  ['arrow', 'Arrow', '↗'],
  ['frame', 'Frame', '▣']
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
      className="flex gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"
    >
      {tools.map(([tool, label, icon]) => (
        <button
          key={tool}
          disabled={readOnly && tool !== 'select' && tool !== 'hand'}
          title={label}
          aria-label={label}
          aria-pressed={current === tool}
          onClick={() => controller.tool(tool)}
          className={`h-10 w-10 rounded-xl text-xl ${current === tool ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100'}`}
        >
          {icon}
        </button>
      ))}
    </nav>
  )
}

function Status({ controller }: { controller: BoardController }) {
  const status = useView(controller, 'status')

  return (
    <span role="status" className="text-sm text-slate-500">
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
      className="text-xs text-slate-500"
    >
      {status}
    </button>
  )
}

function Zoom({ controller }: { controller: BoardController }) {
  const zoom = useView(controller, 'zoom')

  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2">
      <button aria-label="Zoom out" onClick={() => controller.zoom(zoom / 1.2)}>
        −
      </button>
      <span className="min-w-12 text-center text-sm">
        {Math.round(zoom * 100)}%
      </span>
      <button aria-label="Zoom in" onClick={() => controller.zoom(zoom * 1.2)}>
        +
      </button>
      <button className="text-sm" onClick={() => controller.zoom(1)}>
        Reset
      </button>
    </div>
  )
}

function InspectorFields({
  session,
  controller,
  id
}: {
  session: Session
  controller: BoardController
  id: string
}) {
  const node = useNode(session.projection, id)

  if (!node) {
    return null
  }

  const field = (key: keyof BoardValues, label: string, type = 'number') => (
    <label className="grid gap-1 text-xs text-slate-500">
      {label}
      <input
        aria-label={label}
        type={type}
        value={String(node[key])}
        onChange={(e) =>
          controller.style({
            [key]: type === 'number' ? Number(e.target.value) : e.target.value
          })
        }
        className="w-full rounded-lg border border-slate-200 bg-white p-2 text-sm text-slate-800"
      />
    </label>
  )

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {field('x', 'X')}
        {field('y', 'Y')}
        {field('width', 'Width')}
        {field('height', 'Height')}
      </div>
      {field('rotation', 'Rotation (radians)')}
      {node.kind === 'group' && (
        <button onClick={() => controller.ungroup()}>Ungroup</button>
      )}
      {node.kind !== 'group' && (
        <>
          <div className="grid grid-cols-2 gap-3">
            {field('fill', 'Fill', 'color')}
            {field('border', 'Border', 'color')}
          </div>
          <button
            onClick={() => controller.style({ fill: 'none' })}
            className="text-left text-xs text-slate-500"
          >
            No fill
          </button>
          <label className="grid gap-1 text-xs text-slate-500">
            Border style
            <select
              aria-label="Border style"
              value={node.borderStyle}
              onChange={(e) =>
                controller.style({
                  borderStyle: e.target.value as BoardValues['borderStyle']
                })
              }
              className="rounded-lg border border-slate-200 p-2"
            >
              {['solid', 'dashed', 'dotted', 'none'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            {field('borderWidth', 'Border width')}
            {field('radius', 'Corner radius')}
            {field('opacity', 'Opacity')}
            {field('fillOpacity', 'Fill opacity')}
          </div>
          <button
            onClick={() => controller.edit()}
            className="rounded-lg bg-slate-100 p-2 text-sm"
          >
            Edit text
          </button>
          <div className="grid grid-cols-2 gap-3">
            {field('fontSize', 'Font size')}
            {field('textColor', 'Text color', 'color')}
          </div>
          <label className="grid gap-1 text-xs text-slate-500">
            Text alignment
            <select
              aria-label="Text alignment"
              value={node.textAlign}
              onChange={(e) =>
                controller.style({
                  textAlign: e.target.value as BoardValues['textAlign']
                })
              }
            >
              {['left', 'center', 'right'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-slate-500">
            Vertical alignment
            <select
              aria-label="Vertical alignment"
              value={node.verticalAlign}
              onChange={(e) =>
                controller.style({
                  verticalAlign: e.target.value as BoardValues['verticalAlign']
                })
              }
            >
              {['top', 'middle', 'bottom'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <div className="flex gap-2">
        <button onClick={() => controller.order('front')}>
          Bring to front
        </button>
        <button onClick={() => controller.order('back')}>Send to back</button>
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => controller.duplicate()}
          className="rounded-lg bg-slate-100 p-2 text-sm"
        >
          Duplicate
        </button>
        <button
          onClick={() => controller.remove()}
          className="rounded-lg bg-red-50 p-2 text-sm text-red-600"
        >
          Delete
        </button>
      </div>
    </>
  )
}

function Inspector({
  session,
  controller
}: {
  session: Session
  controller: BoardController
}) {
  const selected = useView(controller, 'selected')

  return (
    <aside
      aria-label="Object properties"
      className="absolute right-5 top-24 z-10 grid max-h-[calc(100vh-140px)] w-60 gap-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      {selected.length > 1 && !session.readOnly && (
        <button onClick={() => controller.group()}>Group selection</button>
      )}
      {selected.length > 1 && !session.readOnly && (
        <div className="grid grid-cols-3 gap-2">
          {(
            ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const
          ).map((alignment) => (
            <button
              key={alignment}
              aria-label={`Align ${alignment}`}
              onClick={() => controller.align(alignment)}
              className="rounded bg-slate-100 p-1 text-xs"
            >
              {alignment}
            </button>
          ))}
        </div>
      )}
      <h2 className="font-semibold">
        {selected.length
          ? `${selected.length} selected`
          : 'Make room for ideas'}
      </h2>
      {selected.length ? (
        <fieldset disabled={session.readOnly} className="grid gap-4">
          <InspectorFields
            session={session}
            controller={controller}
            id={selected[0] ?? ''}
          />
        </fieldset>
      ) : (
        <p className="text-sm leading-6 text-slate-500">
          Choose a tool and draw on the canvas. Select an object to adjust its
          appearance.
        </p>
      )}
    </aside>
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
            className="rounded-lg bg-indigo-600 px-4 py-2 text-white"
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
    <main className="relative h-screen w-screen overflow-hidden bg-slate-50 text-slate-800">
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
      <header className="absolute left-5 right-5 top-5 z-10 flex items-center justify-between">
        <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 font-bold text-white">
            A
          </span>
          <div>
            <h1 className="text-sm font-semibold">Asyra Whiteboard</h1>
            <p className="text-xs text-slate-400">
              {runtime?.session.readOnly ? 'Read-only board' : 'Untitled board'}
            </p>
          </div>
        </div>
        {runtime && (
          <div className="flex items-center gap-3 rounded-xl bg-white p-3">
            <button
              disabled={runtime.session.readOnly}
              aria-label="Undo"
              onClick={() => void runtime.controller.undo()}
            >
              ↶
            </button>
            <button
              disabled={runtime.session.readOnly}
              aria-label="Redo"
              onClick={() => void runtime.controller.redo()}
            >
              ↷
            </button>
            <Status controller={runtime.controller} />
            {runtime.room ? (
              <SharedStatus room={runtime.room} />
            ) : (
              <SaveIndicator session={runtime.session} />
            )}
          </div>
        )}
      </header>
      {runtime && (
        <>
          <div className="absolute bottom-6 left-1/2 z-20 -translate-x-1/2">
            <Toolbar
              controller={runtime.controller}
              readOnly={runtime.session.readOnly}
            />
          </div>
          <div className="absolute bottom-6 left-5 z-20">
            <Zoom controller={runtime.controller} />
          </div>
          {!runtime.session.readOnly && <TransformHandles {...runtime} />}
          {runtime.room && (
            <PeerCursors room={runtime.room} controller={runtime.controller} />
          )}
          <DocumentMenu {...runtime} />
          <DrawingPreview controller={runtime.controller} />
          <ObjectNavigation {...runtime} />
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
