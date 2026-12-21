import {
  type PositionData,
  type SystemContextSnapshot,
  type SystemContextSnapshotWithDetail,
  measureBrowserDragPhase
} from '@asyra/utils'
import { defineFeature } from '@asyra/core'
import { SessionCancelPolicies } from '@asyra/utils'
import {
  elementApis,
  movementApis,
  type MovementTarget,
  selectionApis,
  systemContextApis,
  transactionApis
} from '../../common-apis'
import {
  FEATURE_MOVEMENT_THRESHOLD,
  FeatureNames,
  InputSystemEvents,
  PrimaryToolType
} from '../../constants'
import { resolveCanvasHierarchyTargetAtClientPos } from '../../controllers/canvas-hierarchy-target'

interface MoveElementsState {
  dragStartWorkspacePos: PositionData
  targets: MovementTarget[]
  pointerStart?: PositionData
  latest: PositionData | null
  edits?: { elementId: string; values: Partial<PositionData> }[]
  startedFromSelectionBounds: boolean
  [key: string]: unknown
}

interface MoveElementsApi {
  resolveInitialPositions: (snapshot: SystemContextSnapshot) => {
    dragStartWorkspacePos: PositionData
    targets: MovementTarget[]
    startedFromSelectionBounds: boolean
  } | null
  hasMovedBeyondThreshold: (snapshot: SystemContextSnapshot) => boolean
  [key: string]: unknown
}

const selectionContainsPoint = (
  elementIds: string[],
  point: PositionData
): boolean => {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const elementId of elementIds) {
    const bounds = elementApis.getElementClientBounds(elementId)

    if (!bounds) {
      continue
    }

    minX = Math.min(minX, bounds.x)
    minY = Math.min(minY, bounds.y)
    maxX = Math.max(maxX, bounds.x + bounds.width)
    maxY = Math.max(maxY, bounds.y + bounds.height)
    // Later bounds can only expand the box. Keep the complete target list.
    if (
      point.x >= minX &&
      point.x <= maxX &&
      point.y >= minY &&
      point.y <= maxY
    ) {
      return true
    }
  }

  return false
}

const api: MoveElementsApi = {
  resolveInitialPositions: (snapshot: SystemContextSnapshot) => {
    if (snapshot.primaryTool !== PrimaryToolType.SELECT || snapshot.keyShift) {
      return null
    }

    if (systemContextApis.getPathEditingMode()) {
      return null
    }

    const dragStartClientPos = snapshot.mouseDragStart ?? snapshot.mousePosition
    const dragStartWorkspacePos =
      elementApis.getMousePosInWorkspace(dragStartClientPos)

    if (!dragStartWorkspacePos) {
      return null
    }

    const selectedElementIds = selectionApis.getSelectedIds()

    const unlocked = selectedElementIds.filter(
      (id) => !elementApis.isElementLocked(id)
    )

    if (unlocked.length) {
      if (selectionContainsPoint(unlocked, dragStartClientPos)) {
        return {
          dragStartWorkspacePos,
          targets: movementApis.targets(unlocked),
          startedFromSelectionBounds: true
        }
      }
    }

    const hoveredElementId = resolveCanvasHierarchyTargetAtClientPos(snapshot)

    if (!hoveredElementId) {
      return null
    }

    const selected = selectedElementIds.includes(hoveredElementId)

    if (
      selected
        ? !unlocked.includes(hoveredElementId)
        : elementApis.isElementLocked(hoveredElementId)
    ) {
      return null
    }

    if (!selected) {
      selectionApis.selectElements([hoveredElementId], { undoable: false })
    }

    return {
      dragStartWorkspacePos,
      targets: movementApis.targets(selected ? unlocked : [hoveredElementId]),
      startedFromSelectionBounds: false
    }
  },

  hasMovedBeyondThreshold: (snapshot: SystemContextSnapshot) => {
    const dragStart = snapshot.mouseDragStart ?? snapshot.mousePosition

    return elementApis.hasMovedBeyondThreshold(
      dragStart,
      snapshot.mousePosition,
      FEATURE_MOVEMENT_THRESHOLD.moveElement
    )
  }
}

// Keep the net authored edit separately from the sparse transition. Never
// overwrite a presented override when an axis returns to its starting point.
function applyPoint(state: MoveElementsState, point: PositionData) {
  const start = state.dragStartWorkspacePos
  const previous = state.latest ?? start
  const changeX = point.x !== previous.x,
    changeY = point.y !== previous.y

  if (!changeX && !changeY) {
    return
  }

  const dx = point.x - start.x,
    dy = point.y - start.y
  const edits = (state.edits ??= state.targets.map(({ elementId }) => ({
    elementId,
    values: {} as Partial<PositionData>
  })))
  const preview = state.targets.map(({ elementId, authored, presented }, i) => {
    const values: Partial<PositionData> = {}
    const net = edits[i].values

    if (changeX) {
      if (dx === 0) {
        delete net.x
        values.x = presented.x
      } else {
        values.x = net.x = authored.x + dx
      }
    }

    if (changeY) {
      if (dy === 0) {
        delete net.y
        values.y = presented.y
      } else {
        values.y = net.y = authored.y + dy
      }
    }

    return { elementId, values }
  })

  state.latest = point
  movementApis.preview(preview)
}

function restorePreview(state: MoveElementsState) {
  applyPoint(state, state.dragStartWorkspacePos)
}

export const moveElementsSession = {
  onStart: (snapshot: SystemContextSnapshot) => {
    const initialState = api.resolveInitialPositions(snapshot)

    if (!initialState) {
      return null
    }

    return {
      ...initialState,
      pointerStart: snapshot.mouseDragStart ?? snapshot.mousePosition,
      latest: null
    }
  },

  onUpdate: (snapshot: SystemContextSnapshot, state: MoveElementsState) => {
    if (
      !snapshot.mouseDragging ||
      (!state.latest && !api.hasMovedBeyondThreshold(snapshot))
    ) {
      return
    }

    const currentWorkspacePos = elementApis.getMousePosInWorkspace(
      snapshot.mousePosition
    )

    if (!currentWorkspacePos) {
      return
    }

    measureBrowserDragPhase('move-elements:apply-positions', () =>
      applyPoint(state, currentWorkspacePos)
    )
  },

  onEnd: (
    snapshot: SystemContextSnapshotWithDetail,
    state: MoveElementsState
  ) => {
    const releaseOnly =
      !state.latest &&
      state.pointerStart &&
      !snapshot.detail?.cancelled &&
      elementApis.hasMovedBeyondThreshold(
        state.pointerStart,
        snapshot.mousePosition,
        FEATURE_MOVEMENT_THRESHOLD.moveElement
      )

    if (!state.latest && !releaseOnly) {
      if (snapshot.detail?.cancelled || !state.startedFromSelectionBounds) {
        return
      }

      const hoveredElementId = resolveCanvasHierarchyTargetAtClientPos(snapshot)
      const hoveredSelectionId =
        hoveredElementId &&
        !elementApis.isElementLocked(hoveredElementId) &&
        elementApis.isElementVisible(hoveredElementId)
          ? hoveredElementId
          : null

      const nextSelectionIds = hoveredSelectionId ? [hoveredSelectionId] : []
      const currentSelectionIds = selectionApis.getSelectedIds()

      if (
        nextSelectionIds.length === currentSelectionIds.length &&
        nextSelectionIds.every((id) => currentSelectionIds.includes(id))
      ) {
        return
      }

      transactionApis.runTransaction(() => {
        selectionApis.selectElements(nextSelectionIds)
      })

      return
    }

    try {
      const point = snapshot.detail?.cancelled
        ? state.latest
        : (elementApis.getMousePosInWorkspace(snapshot.mousePosition) ??
          state.latest)

      if (!point) {
        return
      }

      applyPoint(state, point)
      const start = state.dragStartWorkspacePos

      if (state.edits && (point.x !== start.x || point.y !== start.y)) {
        movementApis.commit(state.edits)
      }
    } catch (error) {
      restorePreview(state)
      throw error
    }
  },

  onCancel: (_snapshot: SystemContextSnapshot, state: MoveElementsState) => {
    restorePreview(state)

    return undefined
  }
}

export const moveElementsFeature = defineFeature<
  MoveElementsApi,
  MoveElementsState
>(FeatureNames.MOVE_ELEMENTS, InputSystemEvents.INPUT_DRAG, {
  priority: 8,
  exclusive: true,
  cancelPolicy: SessionCancelPolicies.COMMIT_CURRENT,
  api,
  session: moveElementsSession
})

export default moveElementsFeature
