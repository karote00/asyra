import type { BoardProjection } from './board'
import type { BoardNode } from '../domain/model'

/** A scoped external-store snapshot for one selection, never a document copy. */
export function createSelectionView(
  projection: Pick<BoardProjection, 'get' | 'subscribe'>,
  ids: readonly string[]
) {
  const rows = new Map(ids.map((id) => [id, projection.get(id)]))
  let value = [...rows.values()].filter((node): node is BoardNode =>
    Boolean(node)
  )
  const listeners = new Set<() => void>()
  let releases: (() => void)[] = []

  function refresh(id: string) {
    const next = projection.get(id)

    if (rows.get(id) === next) {
      return
    }

    rows.set(id, next)
    value = [...rows.values()].filter((node): node is BoardNode =>
      Boolean(node)
    )
    listeners.forEach((listener) => listener())
  }

  return {
    get: () => value,

    subscribe(listener: () => void) {
      listeners.add(listener)
      if (listeners.size === 1) {
        releases = ids.map((id) => projection.subscribe(id, () => refresh(id)))
        ids.forEach(refresh)
      }

      return () => {
        listeners.delete(listener)
        if (!listeners.size) {
          releases.forEach((release) => release())
          releases = []
        }
      }
    }
  }
}
