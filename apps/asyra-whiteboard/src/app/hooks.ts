import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { Core } from '@asyra/core'
import type { BoardController, ViewState } from '../controllers/board'
import type { BoardGeometry } from '../projections/board'

export function useView<K extends keyof ViewState>(
  controller: BoardController,
  key: K
) {
  return useSyncExternalStore(
    (fn) => controller.subscribe(key, fn),
    () => controller.get(key)
  )
}

export function useNode(projection: BoardGeometry, id: string) {
  // Only the mounted reader retains a snapshot. Arrow and ancestor changes
  // can invalidate the display without changing the node's local properties.
  const subscribe = useCallback(
    (notify: () => void) =>
      id ? projection.subscribe(id, notify) : () => undefined,
    [projection, id]
  )
  const revision = useSyncExternalStore(subscribe, () =>
    id ? projection.revision : 0
  )

  return useMemo(
    () => (id ? projection.get(id) : undefined),
    [projection, id, revision]
  )
}

export function useProperty<T extends number | string | boolean>(
  core: Core,
  key: string
) {
  const subscribe = useCallback(
    (notify: () => void) => core.onUIPropertyChange(key, notify),
    [core, key]
  )

  return useSyncExternalStore(subscribe, () => core.getUIProperty<T>(key))
}
