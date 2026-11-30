import { useMemo, useSyncExternalStore } from 'react'
import { createSelectionView } from '../projections/selection'
import type { BoardController, ViewState } from '../controllers/board'
import type { BoardProjection } from '../projections/board'

export function useView<K extends keyof ViewState>(
  controller: BoardController,
  key: K
) {
  return useSyncExternalStore(
    (fn) => controller.subscribe(key, fn),
    () => controller.get(key)
  )
}

export function useNode(projection: BoardProjection, id: string) {
  return useSyncExternalStore(
    (fn) => projection.subscribe(id, fn),
    () => projection.get(id)
  )
}

export function useNodes(projection: BoardProjection, ids: readonly string[]) {
  const view = useMemo(
    () => createSelectionView(projection, ids),
    [projection, ids]
  )

  return useSyncExternalStore(view.subscribe, view.get)
}
