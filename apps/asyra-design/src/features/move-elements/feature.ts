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
import { selectedElements } from '../../controllers/element-selection'
import { resolveCanvasHierarchyTargetAtClientPos } from '../../controllers/canvas-hierarchy-target'

interface MoveElementsState {
  pointerStart: PositionData
  dragStartWorkspacePos?: PositionData
  ids?: readonly string[]
  origins?: readonly Float64Array[]
  samples?: Partial<Record<'x' | 'y', Float64Array>>
  lastPointer?: PositionData
  latest: PositionData | null
  edits?: { elementId: string; values: Partial<PositionData> }[]
  startedFromSelectionBounds: boolean
  clickTarget?: string | null
  [key: string]: unknown
}

const selectionContainsPoint = (
  elementIds: ReadonlySet<string>,
  point: PositionData
): boolean => {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const elementId of elementIds) {
    if (elementApis.isElementLocked(elementId)) {
      continue
    }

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

// Only a gap or overlapping candidate needs the selection enclosure.
// A normal selected hover already belongs to the resolved hierarchy.
function begin(snapshot: SystemContextSnapshot): MoveElementsState | null {
  if (
    snapshot.primaryTool !== PrimaryToolType.SELECT ||
    snapshot.keyShift ||
    systemContextApis.getPathEditingMode()
  ) {
    return null
  }

  const pointerStart = snapshot.mouseDragStart ?? snapshot.mousePosition
  const selection = selectedElements()
  const hovered = snapshot.hoveredElementId

  if (
    (hovered && selection.has(hovered)) ||
    ((!hovered || selection.size > 1) &&
      selectionContainsPoint(selection, pointerStart))
  ) {
    return {
      pointerStart,
      latest: null,
      startedFromSelectionBounds: true,
      clickTarget: hovered ?? undefined
    }
  }

  const id = hovered ?? resolveCanvasHierarchyTargetAtClientPos(snapshot)

  if (
    !id ||
    elementApis.isElementLocked(id) ||
    !elementApis.isElementVisible(id)
  ) {
    return null
  }

  if (!selection.has(id)) {
    selectionApis.selectElements([id], { undoable: false })
  }

  return { pointerStart, latest: null, startedFromSelectionBounds: false }
}

function applyPoint(state: MoveElementsState, point: PositionData) {
  const start = state.dragStartWorkspacePos

  if (!start) {
    return
  }

  const previous = state.latest ?? start
  const changeX = point.x !== previous.x,
    changeY = point.y !== previous.y

  if (!changeX && !changeY) {
    return
  }

  const dx = point.x - start.x,
    dy = point.y - start.y

  if (!state.ids) {
    const movable: string[] = []

    for (const id of selectedElements()) {
      if (!elementApis.isElementLocked(id)) {
        movable.push(id)
      }
    }

    state.ids = movable
  }

  const ids = state.ids

  if (!ids.length) {
    return
  }

  const origins = (state.origins ??= movementApis.origins(ids))
  const edits = (state.edits ??= ids.map((elementId) => ({
    elementId,
    values: {} as Partial<PositionData>
  })))
  const samples = (state.samples ??= {} as Partial<
    Record<'x' | 'y', Float64Array>
  >)
  const fields: { key: 'x' | 'y'; values: Float64Array }[] = []

  const setAxis = (key: 'x' | 'y', base: Float64Array, delta: number) => {
    const values = (samples[key] ??= new Float64Array(ids.length))

    if (delta === 0) {
      values.set(base)
      if (key === 'x') {
        for (const edit of edits) {
          delete edit.values.x
        }
      } else {
        for (const edit of edits) {
          delete edit.values.y
        }
      }
    } else {
      for (let i = 0; i < ids.length; i++) {
        values[i] = edits[i].values[key] = base[i] + delta
      }
    }

    fields.push({ key, values })
  }

  if (changeX) {
    setAxis('x', origins[0], dx)
  }

  if (changeY) {
    setAxis('y', origins[1], dy)
  }

  state.latest = point
  movementApis.preview({ elementIds: ids, fields })
}

function restorePreview(state: MoveElementsState) {
  if (state.dragStartWorkspacePos) {
    applyPoint(state, state.dragStartWorkspacePos)
  }
}

function sample(state: MoveElementsState, pointer: PositionData) {
  if (state.lastPointer?.x === pointer.x && state.lastPointer.y === pointer.y) {
    return
  }

  const start =
    state.dragStartWorkspacePos ??
    elementApis.getMousePosInWorkspace(state.pointerStart)

  if (!start) {
    return
  }

  state.dragStartWorkspacePos = start
  const point = elementApis.getMousePosInWorkspace(pointer)

  if (!point) {
    return
  }

  measureBrowserDragPhase('move-elements:apply-positions', () =>
    applyPoint(state, point)
  )
  state.lastPointer = pointer
}

export const moveElementsSession = {
  onStart: begin,

  onUpdate: (snapshot: SystemContextSnapshot, state: MoveElementsState) => {
    if (snapshot.mouseDragging) {
      sample(state, snapshot.mousePosition)
    }
  },

  onEnd: (
    snapshot: SystemContextSnapshotWithDetail,
    state: MoveElementsState
  ) => {
    const releaseOnly =
      !state.lastPointer &&
      !snapshot.detail?.cancelled &&
      elementApis.hasMovedBeyondThreshold(
        state.pointerStart,
        snapshot.mousePosition,
        FEATURE_MOVEMENT_THRESHOLD.moveElement
      )

    if (!state.lastPointer && !releaseOnly) {
      if (snapshot.detail?.cancelled || !state.startedFromSelectionBounds) {
        return
      }

      const hoveredElementId =
        state.clickTarget ?? resolveCanvasHierarchyTargetAtClientPos(snapshot)
      const hoveredSelectionId =
        hoveredElementId &&
        !elementApis.isElementLocked(hoveredElementId) &&
        elementApis.isElementVisible(hoveredElementId)
          ? hoveredElementId
          : null

      const nextSelectionIds = hoveredSelectionId ? [hoveredSelectionId] : []
      const currentSelectionIds = selectedElements()

      if (
        nextSelectionIds.length === currentSelectionIds.size &&
        nextSelectionIds.every((id) => currentSelectionIds.has(id))
      ) {
        return
      }

      transactionApis.runTransaction(() => {
        selectionApis.selectElements(nextSelectionIds)
      })

      return
    }

    try {
      if (!snapshot.detail?.cancelled) {
        sample(state, snapshot.mousePosition)
      }

      const point = state.latest,
        start = state.dragStartWorkspacePos

      if (
        point &&
        start &&
        state.edits &&
        (point.x !== start.x || point.y !== start.y)
      ) {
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
  Record<string, never>,
  MoveElementsState
>(FeatureNames.MOVE_ELEMENTS, InputSystemEvents.INPUT_DRAG, {
  priority: 8,
  exclusive: true,
  cancelPolicy: SessionCancelPolicies.COMMIT_CURRENT,
  session: moveElementsSession
})

export default moveElementsFeature
