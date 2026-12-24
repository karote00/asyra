import type {
  PositionData,
  SceneTreeChange,
  SelectionDelta
} from '@asyra/utils'
import type { PresetCoreAPIs, PresetDependencies } from '../types.js'

type AppliedBatch = NonNullable<
  ReturnType<PresetDependencies['sceneTree']['getAppliedFieldBatch']>
>
export type SelectionBatch = Pick<
  AppliedBatch,
  'keys' | 'translation' | 'order'
>

export interface SelectionOverlay {
  selectionChanged(delta: SelectionDelta): void
  contains(point: PositionData): boolean
  invalidate(changes?: readonly SceneTreeChange[], batch?: SelectionBatch): void
}

const overlays = new WeakMap<PresetCoreAPIs, SelectionOverlay>()

export function bindSelectionOverlay(
  core: PresetCoreAPIs,
  overlay: SelectionOverlay
) {
  overlays.set(core, overlay)

  return () => {
    if (overlays.get(core) === overlay) {
      overlays.delete(core)
    }
  }
}

/** Query only the active 2D overlay in canvas coordinates. */
export function isPointInSelectionOverlay(
  core: PresetCoreAPIs,
  point: PositionData
) {
  return overlays.get(core)?.contains(point) ?? false
}

export function updateSelectionOverlay(
  core: PresetCoreAPIs,
  delta: SelectionDelta
) {
  overlays.get(core)?.selectionChanged(delta)
}

export function invalidateSelectionOverlay(
  core: PresetCoreAPIs,
  changes?: readonly SceneTreeChange[],
  batch?: SelectionBatch
) {
  overlays.get(core)?.invalidate(changes, batch)
}
