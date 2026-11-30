import { useSyncExternalStore } from 'react'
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
