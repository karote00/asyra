import { useRef, useState, useSyncExternalStore } from 'react'
import type { createSession } from '../init/session'
import type { BoardController } from '../controllers/board'
import { useView, useNode } from './hooks'
import { Dialog } from './dialog'
import { IconButton } from './icons'

interface NavigationProps {
  session: ReturnType<typeof createSession>
  controller: BoardController
}

function NavigationContents({
  session,
  controller,
  ids,
  close
}: NavigationProps & {
  ids: readonly string[]
  close(): void
}) {
  const selected = useView(controller, 'selected')
  const node = useNode(session.projection, selected[0] ?? '')
  const emptyLabel = ids.length ? 'Select an object' : 'No objects yet'

  return (
    <div className="p-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="px-1 text-xs font-semibold">Objects</h2>
        <IconButton
          label="Close object navigation"
          icon="close"
          onClick={close}
        />
      </div>
      <div className="px-1 pb-3 pt-1">
        <p className="line-clamp-2 text-sm font-medium capitalize">
          {node ? node.text || node.kind : emptyLabel}
        </p>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {ids.length
            ? 'Use the arrows to select and reveal an object on the canvas.'
            : 'Add a shape, note or image to your board.'}
        </p>
      </div>
      <div className="flex items-center justify-between rounded-lg bg-slate-50 px-1 py-1">
        <IconButton
          label="Previous object"
          icon="previous"
          disabled={!ids.length}
          onClick={() => controller.navigate(-1)}
        />
        <span
          aria-live="polite"
          className="text-xs tabular-nums text-slate-500"
        >
          {node
            ? `${ids.indexOf(node.id) + 1} of ${ids.length}`
            : `${ids.length} objects`}
        </span>
        <IconButton
          label="Next object"
          icon="next"
          disabled={!ids.length}
          onClick={() => controller.navigate(1)}
        />
      </div>
    </div>
  )
}

export function ObjectNavigation({ session, controller }: NavigationProps) {
  const ids = useSyncExternalStore(
    session.projection.subscribeIds,
    session.projection.getIds
  )
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLElement>(null)

  return (
    <nav
      ref={anchor}
      aria-label="Object navigation"
      className="pointer-events-auto inline-flex rounded-xl border border-slate-200/80 bg-white p-1 shadow-sm"
    >
      <IconButton
        label="Browse objects"
        icon="objects"
        tooltipAlign="start"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      />
      <span className="sr-only" aria-live="polite">
        {ids.length} objects
      </span>
      {open && (
        <Dialog
          label="Objects"
          anchor={anchor}
          placement="top"
          onClose={() => setOpen(false)}
        >
          <NavigationContents
            session={session}
            controller={controller}
            ids={ids}
            close={() => setOpen(false)}
          />
        </Dialog>
      )}
    </nav>
  )
}
