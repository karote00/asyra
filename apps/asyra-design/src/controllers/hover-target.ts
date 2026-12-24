import { PrimaryToolType } from '../constants'
import { updateSelectionHover } from './selection-hover'
import type { SystemContextSnapshot } from '@asyra/utils'
import { elementApis, systemContextApis } from '../common-apis'
import {
  clearCanvasHit,
  sampleCanvasHit,
  resolveCurrentCanvasHierarchyTarget
} from './canvas-hierarchy-target'

/** One target policy for pointer events and post-mutation reevaluation. */
export const publishHoverTarget = (
  rawElementId: string | null,
  snapshot: Pick<SystemContextSnapshot, 'keyMeta' | 'keyCtrl'>
) => {
  const pathId = systemContextApis.getPathEditingVectorId()
  const outsideEditingTarget = pathId && rawElementId && rawElementId !== pathId
  const target = outsideEditingTarget
    ? null
    : resolveCurrentCanvasHierarchyTarget(rawElementId, snapshot)
  const hoveredId =
    target &&
    !elementApis.isElementLocked(target) &&
    elementApis.isElementVisible(target)
      ? target
      : null

  systemContextApis.updateHoveredElementId(hoveredId)

  return { hoveredId }
}

type HoverSnapshot = Pick<
  SystemContextSnapshot,
  'mousePosition' | 'keyMeta' | 'keyCtrl'
> &
  Partial<Pick<SystemContextSnapshot, 'primaryTool' | 'keyShift'>>

export const refreshHoverAtPointer = (snapshot: HoverSnapshot) => {
  const { mousePosition, primaryTool, keyShift, keyCtrl, keyMeta } = snapshot
  const useBox =
    primaryTool === PrimaryToolType.SELECT &&
    !keyShift &&
    !keyCtrl &&
    !keyMeta &&
    !systemContextApis.getPathEditingVectorId()

  const box = updateSelectionHover(mousePosition, useBox)

  if (box) {
    clearCanvasHit()
    systemContextApis.updateHoveredElementId(box.hoveredId)

    return box
  }

  return publishHoverTarget(sampleCanvasHit(mousePosition), snapshot)
}
