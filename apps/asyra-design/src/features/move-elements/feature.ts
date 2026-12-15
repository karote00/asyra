import {
  type EVENT_OPTIONS,
  type PositionData,
  type Rect,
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
  latest: PositionData | null
  delivery: { immediate: boolean; release?: () => void }
  published: boolean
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

const MOVE_POSITIONS_OPTIONS = {
  sharedDelivery: 'immediate',
  history: {
    mode: 'replace-latest',
    key: 'move-elements:positions'
  }
} as const satisfies EVENT_OPTIONS

const isPointInsideBounds = (point: PositionData, bounds: Rect): boolean => {
  return (
    point.x >= bounds.x &&
    point.x <= bounds.x + bounds.width &&
    point.y >= bounds.y &&
    point.y <= bounds.y + bounds.height
  )
}

const getSelectionClientBounds = (elementIds: string[]): Rect | null => {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  elementIds.forEach((elementId) => {
    const bounds = elementApis.getElementClientBounds(elementId)

    if (!bounds) {
      return
    }

    minX = Math.min(minX, bounds.x)
    minY = Math.min(minY, bounds.y)
    maxX = Math.max(maxX, bounds.x + bounds.width)
    maxY = Math.max(maxY, bounds.y + bounds.height)
  })

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return null
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY
  }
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
      const selectionBounds = getSelectionClientBounds(unlocked)

      if (
        selectionBounds &&
        isPointInsideBounds(dragStartClientPos, selectionBounds)
      ) {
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

// Compare samples in constant time before preparing a per-element batch.
// On release compare with the start so a final one-axis sample retains both axes.
function positions(
  state: MoveElementsState,
  from: PositionData,
  to: PositionData,
  preview: boolean
) {
  const dx = to.x - state.dragStartWorkspacePos.x
  const dy = to.y - state.dragStartWorkspacePos.y
  const changeX = to.x !== from.x
  const changeY = to.y !== from.y

  return state.targets.map(({ elementId, authored, presented }) => {
    const values: Partial<PositionData> = {}

    if (changeX) {
      values.x = preview && dx === 0 ? presented.x : authored.x + dx
    }

    if (changeY) {
      values.y = preview && dy === 0 ? presented.y : authored.y + dy
    }

    return { elementId, values }
  })
}

function restorePreview(state: MoveElementsState) {
  const start = state.dragStartWorkspacePos
  const last = state.latest

  if (!state.published && last && (last.x !== start.x || last.y !== start.y)) {
    movementApis.preview(positions(state, last, start, true))
  }
}

function applyPoint(
  state: MoveElementsState,
  point: PositionData,
  release: boolean
) {
  const start = state.dragStartWorkspacePos
  const previous = state.latest ?? start
  const shared = state.delivery.immediate
  const publish = release || shared
  const from = publish && !state.published ? start : previous

  // A pointer-up or a joining peer can be the first sample back on an axis.
  // That axis has no net edit but must stop displaying its earlier preview.
  if (publish && !state.published && state.latest) {
    const restored = {
      x: point.x === start.x ? start.x : previous.x,
      y: point.y === start.y ? start.y : previous.y
    }

    if (restored.x !== previous.x || restored.y !== previous.y) {
      movementApis.preview(positions(state, previous, restored, true))
    }
  }

  if (point.x !== from.x || point.y !== from.y) {
    const updates = positions(state, from, point, !publish)

    if (publish) {
      movementApis.commit(updates, shared ? MOVE_POSITIONS_OPTIONS : undefined)
    } else {
      // Cancellation also restores a sample whose projection threw.
      state.latest = point
      movementApis.preview(updates)
    }
  }

  // Once peers have seen an authored sample the session must keep the same
  // history policy even if the last peer leaves before pointer-up.
  state.published = shared
  state.latest = point
}

export const moveElementsSession = {
  onStart: (snapshot: SystemContextSnapshot) => {
    const initialState = api.resolveInitialPositions(snapshot)

    if (!initialState) {
      return null
    }

    transactionApis.configureSharedDeliverySequence({
      mode: 'atomic',
      batchPublications: false,
      slices: []
    })

    const delivery: MoveElementsState['delivery'] = { immediate: false }

    delivery.release = movementApis.observeSharedDelivery(() => {
      delivery.immediate = true
    })

    return {
      ...initialState,
      latest: null,
      delivery,
      published: false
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
      applyPoint(state, currentWorkspacePos, false)
    )
  },

  onEnd: (
    snapshot: SystemContextSnapshotWithDetail,
    state: MoveElementsState
  ) => {
    state.delivery.release?.()
    if (!state.latest) {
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

      applyPoint(state, point, true)
    } catch (error) {
      restorePreview(state)
      throw error
    }
  },

  onCancel: (_snapshot: SystemContextSnapshot, state: MoveElementsState) => {
    state.delivery.release?.()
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
