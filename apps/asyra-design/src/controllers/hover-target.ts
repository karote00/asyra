import { PrimaryToolType } from '../constants'
import { updateSelectionHover } from './selection-hover'
import type { SystemContextSnapshot } from '@asyra/utils'
import { systemContextApis } from '../common-apis'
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
  const hoveredId = outsideEditingTarget
    ? null
    : resolveCurrentCanvasHierarchyTarget(rawElementId, snapshot)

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

  if (systemContextApis.getPathEditingVectorId()) {
    clearCanvasHit()
    systemContextApis.updateHoveredElementId(null)

    return { hoveredId: null }
  }

  const useBox =
    primaryTool === PrimaryToolType.SELECT && !keyShift && !keyCtrl && !keyMeta

  const box = updateSelectionHover(mousePosition, useBox)

  if (box) {
    clearCanvasHit()
    systemContextApis.updateHoveredElementId(box.hoveredId)

    return box
  }

  return publishHoverTarget(sampleCanvasHit(mousePosition), snapshot)
}
