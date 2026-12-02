import { useLayoutEffect, useRef } from 'react'
import type { createSession } from '../init/session'
import type { BoardController } from '../controllers/board'
import type { TextDraft } from '../common-apis/text-edit'
import { transformPoint } from '../domain/geometry'
import { useNode, useView } from './hooks'

type Session = ReturnType<typeof createSession>

function ActiveTextEditor({
  session,
  controller,
  draft
}: {
  session: Session
  controller: BoardController
  draft: TextDraft
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const composing = useRef(false)
  const local = useNode(session.projection, draft.id)
  const camera = useView(controller, 'camera')
  const zoom = useView(controller, 'zoom')
  const retained = useRef({
    node: session.projection.worldNodes.get(draft.id),
    layout: session.projection.getTextLayout(draft.id)
  })

  if (local) {
    retained.current = {
      node: session.projection.worldNodes.get(draft.id),
      layout: session.projection.getTextLayout(draft.id)
    }
  }

  useLayoutEffect(() => {
    const element = input.current
    const host = element?.ownerDocument.defaultView

    element?.focus()
    element?.select()

    const outside = (event: PointerEvent) => {
      if (event.target === input.current) {
        return
      }

      if (composing.current || !controller.commitText()) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }

    host?.addEventListener('pointerdown', outside, true)

    return () => host?.removeEventListener('pointerdown', outside, true)
  }, [controller, draft.id])

  const { node, layout } = retained.current

  if (!node || !layout) {
    return null
  }

  const origin = transformPoint(node, { x: layout.x, y: layout.y })
  const c = Math.cos(node.rotation) * zoom,
    s = Math.sin(node.rotation) * zoom

  const focusCanvas = () =>
    input.current
      ?.closest('main')
      ?.querySelector<HTMLElement>('[data-board-pointer="canvas"]')
      ?.focus({ preventScroll: true })

  const finish = () => {
    if (!composing.current) {
      controller.commitText()
    }
  }

  return (
    <div
      className="absolute left-0 top-0 z-20 origin-top-left"
      style={{
        transform: `matrix(${c},${s},${-s},${c},${camera.x + origin.x * zoom},${camera.y + origin.y * zoom})`
      }}
    >
      <textarea
        ref={input}
        aria-label="Edit text"
        aria-invalid={Boolean(draft.error)}
        aria-description={draft.error}
        value={draft.text}
        maxLength={100000}
        spellCheck={false}
        wrap={node.kind === 'arrow' ? 'off' : 'soft'}
        className="block m-0 resize-none border-0 bg-transparent p-0 outline-none focus-visible:outline-none"
        style={{
          width: layout.width,
          height: layout.height,
          fontFamily: 'Arial',
          fontSize: node.fontSize,
          lineHeight: `${layout.lineHeight}px`,
          textAlign: node.textAlign,
          color: node.textColor,
          opacity: node.opacity,
          whiteSpace: node.kind === 'arrow' ? 'pre' : 'pre-wrap',
          overflowWrap: 'break-word'
        }}
        onChange={(event) => controller.draft(event.target.value)}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={() => {
          composing.current = false
          if (input.current?.ownerDocument.activeElement !== input.current) {
            finish()
          }
        }}
        onPointerDown={(event) => event.stopPropagation()}
        onPointerUp={(event) => event.stopPropagation()}
        onPointerMove={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onWheel={(event) => {
          if (!event.ctrlKey && !event.metaKey) {
            event.stopPropagation()
          }
        }}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (
            composing.current ||
            event.nativeEvent.isComposing ||
            event.keyCode === 229
          ) {
            return
          }

          if (event.key === 'Escape') {
            event.preventDefault()
            void controller.cancel()
            focusCanvas()
          } else if (
            event.key === 'Enter' &&
            (event.metaKey || event.ctrlKey)
          ) {
            event.preventDefault()
            if (controller.commitText()) {
              focusCanvas()
            }
          }
        }}
        onKeyUp={(event) => event.stopPropagation()}
        onBlur={finish}
      />
      {draft.error && (
        <p
          role="alert"
          className="absolute top-full m-0 w-64 bg-white p-1 text-xs text-red-700"
        >
          {draft.error}
        </p>
      )}
    </div>
  )
}

export function TextEditor({
  session,
  controller
}: {
  session: Session
  controller: BoardController
}) {
  const draft = useView(controller, 'draft')

  return draft ? (
    <ActiveTextEditor
      key={draft.id}
      session={session}
      controller={controller}
      draft={draft}
    />
  ) : null
}
