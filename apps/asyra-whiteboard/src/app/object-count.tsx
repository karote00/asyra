import { useSyncExternalStore } from 'react'
import type { createSession } from '../init/session'

export function ObjectCount({
  session
}: {
  session: ReturnType<typeof createSession>
}) {
  const count = useSyncExternalStore(session.projection.subscribeIds, () =>
    session.core.getCanonicalElementCount()
  )

  return (
    <span
      role="status"
      aria-label="Board objects"
      aria-live="polite"
      className="sr-only"
    >
      {count} objects
    </span>
  )
}
