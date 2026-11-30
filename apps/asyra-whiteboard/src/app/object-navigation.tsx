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
      className="absolute bottom-24 left-5 z-20 grid max-w-48 gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs"
    >
      <span aria-live="polite">
        {node
          ? `${ids.indexOf(node.id) + 1} of ${ids.length} - ${node.text || node.kind}`
          : `${ids.length} objects`}
      </span>
      <div className="flex gap-3">
        <button disabled={!ids.length} onClick={() => controller.navigate(-1)}>
          Previous object
        </button>
        <button disabled={!ids.length} onClick={() => controller.navigate(1)}>
          Next object
        </button>
      </div>
    </nav>
  )
}
