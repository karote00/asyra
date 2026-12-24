import {
  defaultPrimaryTool,
  featureEnabled,
  toolId,
  type DisabledCommandBehavior
} from '../../workspace-features'
import {
  type EVENT_OPTIONS,
  type PositionData,
  type Rect,
  type SystemContextSnapshot,
  type SystemContextSnapshotWithDetail,
  rectFromPoints
} from '@asyra/utils'
import { defineFeature } from '@asyra/core'
import { SessionCancelPolicies } from '@asyra/utils'
import {
  elementApis,
  movementApis,
  selectionApis,
  systemContextApis
} from '../../common-apis'
import {
  FEATURE_MOVEMENT_THRESHOLD,
  FeatureNames,
  InputSystemEvents,
  PrimaryToolType
} from '../../constants'
import { resolveCreateElementParentAtClientPos } from '../../controllers/canvas-hierarchy-target'

interface CreateElementState {
  elementId: string | null
  parentId: string
  dragStartWorkspacePos: PositionData | null
  latestBounds: Rect | null
  [key: string]: unknown
}

interface CreateElementAPI {
  createElement: (
    position: PositionData,
    type: string,
    parentId: string
  ) => string | null
  updateElementSizeAndPosition: (
    elementId: string,
    dragStart: PositionData,
    currentPos: PositionData
  ) => Rect
  resetElementSize: (elementId: string, options?: EVENT_OPTIONS) => void
  hasMovedBeyondThreshold: (
    clientDragStart: PositionData,
    clientCurrentPos: PositionData
  ) => boolean
  [key: string]: unknown
}

export function createDesignShape(
  shape: { type: string } & (
    | { clientPosition: PositionData; parentId: string }
    | { workspacePosition: PositionData; parentId: string }
    | { workspacePosition: PositionData; width: number; height: number }
  ),
  behavior?: DisabledCommandBehavior
) {
  if (!featureEnabled(toolId(shape.type), behavior)) {
    return null
  }

  if ('parentId' in shape) {
    return elementApis.createElement(shape, { sharedDelivery: 'immediate' })
  }

  const { workspacePosition, width, height } = shape

  if (
    ![workspacePosition.x, workspacePosition.y, width, height].every(
      Number.isFinite
    ) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new TypeError('Expected finite coordinates and positive dimensions')
  }

  return elementApis.createElement(shape)
}

const api: CreateElementAPI = {
  createElement: (position: PositionData, type: string, parentId: string) => {
    return createDesignShape({ type, clientPosition: position, parentId })
  },

  updateElementSizeAndPosition: (
    elementId: string,
    dragStart: PositionData,
    currentPos: PositionData
  ) => {
    const bounds = rectFromPoints(dragStart, currentPos)

    movementApis.preview([{ elementId, values: bounds }])

    return bounds
  },

  resetElementSize: (elementId, options) => {
    elementApis.resetElementSize(elementId, options)
  },

  hasMovedBeyondThreshold: (
    clientDragStart: PositionData,
    clientCurrentPos: PositionData
  ) => {
    return elementApis.hasMovedBeyondThreshold(
      clientDragStart,
      clientCurrentPos,
      FEATURE_MOVEMENT_THRESHOLD.createElement
    )
  }
}

export const createElementSession = {
  onStart: (snapshot: SystemContextSnapshot) => {
    const { primaryTool } = snapshot

    if (
      primaryTool !== PrimaryToolType.RECTANGLE &&
      primaryTool !== PrimaryToolType.OVAL
    ) {
      return null
    }

    const parentId = resolveCreateElementParentAtClientPos(snapshot)

    if (!parentId) {
      return null
    }

    const dragStartWorkspace = elementApis.getMousePosInWorkspace({
      x: snapshot.mousePosition.x,
      y: snapshot.mousePosition.y
    })

    if (!dragStartWorkspace) {
      return null
    }

    const elementId = createDesignShape({
      type: primaryTool,
      workspacePosition: dragStartWorkspace,
      parentId
    })

    if (!elementId) {
      return null
    }

    selectionApis.selectElements([elementId], {
      sharedDelivery: 'immediate'
    })

    return {
      elementId,
      parentId,
      dragStartWorkspacePos: dragStartWorkspace,
      latestBounds: null
    } as CreateElementState
  },

  onUpdate: (snapshot: SystemContextSnapshot, state: CreateElementState) => {
    if (!state || state.elementId === null || !state.dragStartWorkspacePos) {
      return
    }

    if (!snapshot.mouseDragging) {
      return
    }

    const currentWorkspacePos = elementApis.getMousePosInWorkspace({
      x: snapshot.mousePosition.x,
      y: snapshot.mousePosition.y
    })

    if (!currentWorkspacePos) {
      return
    }

    const dragStartParentPos = elementApis.getPositionInParent(
      state.parentId,
      state.dragStartWorkspacePos
    )
    const currentParentPos = elementApis.getPositionInParent(
      state.parentId,
      currentWorkspacePos
    )

    if (!dragStartParentPos || !currentParentPos) {
      return
    }

    state.latestBounds = api.updateElementSizeAndPosition(
      state.elementId,
      dragStartParentPos,
      currentParentPos
    )
  },

  onEnd: (
    snapshot: SystemContextSnapshotWithDetail,
    state: CreateElementState
  ) => {
    if (!state || state.elementId === null) {
      return
    }

    if (snapshot.detail?.cancelled) {
      // This creation feature explicitly commits the current sample on tool changes.
      if (state.latestBounds) {
        elementApis.changeElementGeometry(state.elementId, state.latestBounds, {
          sharedDelivery: 'immediate'
        })
      }

      systemContextApis.switchPrimaryTool(defaultPrimaryTool)

      return
    }

    // If user just clicked without significant drag, reset to default size
    // This handles accidental movements (hand tremors, etc.)
    const hasSignificantMove =
      state.latestBounds !== null ||
      api.hasMovedBeyondThreshold(
        snapshot.mouseDragStart || snapshot.mousePosition,
        snapshot.mousePosition
      )

    if (!hasSignificantMove) {
      api.resetElementSize(state.elementId, { sharedDelivery: 'immediate' })
    } else {
      const currentWorkspacePos = elementApis.getMousePosInWorkspace({
        x: snapshot.mousePosition.x,
        y: snapshot.mousePosition.y
      })
      const currentParentPos = currentWorkspacePos
        ? elementApis.getPositionInParent(state.parentId, currentWorkspacePos)
        : null
      const dragStartWorkspacePos = state.dragStartWorkspacePos
      const dragStartParentPos = dragStartWorkspacePos
        ? elementApis.getPositionInParent(state.parentId, dragStartWorkspacePos)
        : null

      // The parent may have rebased since the last presentation.
      const bounds =
        currentParentPos && dragStartParentPos
          ? rectFromPoints(dragStartParentPos, currentParentPos)
          : state.latestBounds

      if (bounds) {
        elementApis.changeElementGeometry(state.elementId, bounds, {
          sharedDelivery: 'immediate'
        })
      }
    }

    if (
      snapshot.primaryTool === PrimaryToolType.RECTANGLE ||
      snapshot.primaryTool === PrimaryToolType.OVAL
    ) {
      systemContextApis.switchPrimaryTool(defaultPrimaryTool)
    }
  },

  onCancel: () => undefined
}

export const createElementFeature = defineFeature<
  CreateElementAPI,
  CreateElementState
>(FeatureNames.CREATE_ELEMENT, InputSystemEvents.INPUT_DRAG, {
  priority: 10,
  exclusive: true,
  cancelPolicy: SessionCancelPolicies.COMMIT_CURRENT,
  api,
  session: createElementSession
})
