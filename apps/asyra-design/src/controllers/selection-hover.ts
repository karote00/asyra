import { isPointInSelectionOverlay } from '@asyra/preset'
import type { PositionData } from '@asyra/utils'
import core from '../contexts'
import { selectedElements } from './element-selection'

const inside = new WeakMap<ReadonlySet<string>, PositionData>()

export function updateSelectionHover(point: PositionData, enabled: boolean) {
  const selection = selectedElements()

  if (enabled && selection.size && isPointInSelectionOverlay(core, point)) {
    inside.set(selection, { x: point.x, y: point.y })

    return {
      hoveredId:
        selection.size === 1 ? (selection.values().next().value ?? null) : null
    }
  }

  inside.delete(selection)

  return null
}

export function isSelectionHovered(
  selection: ReadonlySet<string>,
  point: PositionData
) {
  const hover = inside.get(selection)

  return selection.size > 0 && hover?.x === point.x && hover.y === point.y
}
