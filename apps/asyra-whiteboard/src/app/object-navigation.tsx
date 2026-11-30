import { IconButton } from './icons'
import { useSyncExternalStore } from 'react'
import type { createSession } from '../init/session'
import type { BoardController } from '../controllers/board'
import { useView, useNode } from './hooks'

export function ObjectNavigation({
  session,
  controller
}: {
  session: ReturnType<typeof createSession>
  controller: BoardController
}) {
  const ids = useSyncExternalStore(
    session.projection.subscribeIds,
    session.projection.getIds
  )
  const selected = useView(controller, 'selected'),
    node = useNode(session.projection, selected[0] ?? '')

  return (
    <nav
      aria-label="Object navigation"
      className="pointer-events-auto flex w-full min-w-0 max-w-48 items-center gap-1 rounded-xl border border-slate-200/80 bg-white p-1 text-[10px] shadow-sm"
    >
      <span aria-live="polite" className="min-w-0 truncate px-2">
        {node
          ? `${ids.indexOf(node.id) + 1} of ${ids.length} - ${node.text || node.kind}`
          : `${ids.length} objects`}
      </span>
      <div className="flex shrink-0">
        <IconButton
          label="Previous object"
          icon="previous"
          disabled={!ids.length}
          onClick={() => controller.navigate(-1)}
          size="narrow"
        />
        <IconButton
          label="Next object"
          icon="next"
          disabled={!ids.length}
          onClick={() => controller.navigate(1)}
          size="narrow"
        />
      </div>
    </nav>
  )
}
