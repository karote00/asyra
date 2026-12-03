import { useSyncExternalStore } from 'react'
import type { createSession } from '../init/session'

export function ObjectCount({
  session
}: {
  session: ReturnType<typeof createSession>
}) {
  const ids = useSyncExternalStore(
    session.projection.subscribeIds,
    session.projection.getIds
  )

  return (
    <span
      role="status"
      aria-label="Board objects"
      aria-live="polite"
      className="sr-only"
    >
      {ids.length} objects
    </span>
  )
}
