import core from '@asyra/core'
import {
  type PositionData,
  type SystemContextSnapshot,
  type SystemContextSnapshotWithDetail,
  measureBrowserDragPhase
} from '@asyra/utils'
import type { ComputedUpdateBatch } from '@asyra/scene-tree'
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
import { resolveCanvasHierarchyTargetAtClientPos } from '../../controllers/canvas-hierarchy-target'
import { selectedElements } from '../../controllers/element-selection'
import { isSelectionHovered } from '../../controllers/selection-hover'

interface MoveElementsState {
  pointerStart: PositionData
  dragStartWorkspacePos?: PositionData
  ids?: readonly string[]
  origins?: readonly Float64Array[]
  samples?: Partial<Record<'x' | 'y', Float64Array>>
  lastPointer?: PositionData
  latest: PositionData | null
  startedFromSelectionBounds: boolean
  clickTarget?: string | null
  [key: string]: unknown
}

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

  const box =
    !snapshot.keyMeta &&
    !snapshot.keyCtrl &&
    isSelectionHovered(selection, pointerStart)

  if (box || (hovered && selection.has(hovered))) {
    return {
      pointerStart,
      latest: null,
      startedFromSelectionBounds: true,
      clickTarget: box ? undefined : hovered
    }
  }

  const id = hovered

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
  const samples = (state.samples ??= {} as Partial<
    Record<'x' | 'y', Float64Array>
  >)
  const fields: ComputedUpdateBatch['fields'][number][] = []

  const setAxis = (key: 'x' | 'y', base: Float64Array, delta: number) => {
    const values = (samples[key] ??= new Float64Array(ids.length))

    if (delta === 0) {
      values.set(base)
    } else {
      for (let i = 0; i < ids.length; i++) {
        values[i] = base[i] + delta
      }
    }

    fields.push({
      key,
      values,
      offset: { origins: base, from: previous[key] - start[key], to: delta }
    })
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

      // A box drag never needs a child. Resolve only a confirmed plain click.
      const hoveredElementId =
        state.clickTarget === undefined
          ? resolveCanvasHierarchyTargetAtClientPos({
              mousePosition: state.pointerStart,
              keyMeta: snapshot.keyMeta,
              keyCtrl: snapshot.keyCtrl
            })
          : state.clickTarget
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

      if (point && start && state.ids) {
        const keys = (['x', 'y'] as const).filter(
          (key) => point[key] !== start[key]
        )

        if (keys.length) {
          movementApis.commit(state.ids, keys)
        }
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

export const moveElementsFeature = core.defineFeature<
  Record<string, never>,
  MoveElementsState
>(FeatureNames.MOVE_ELEMENTS, InputSystemEvents.INPUT_DRAG, {
  priority: 8,
  exclusive: true,
  cancelPolicy: SessionCancelPolicies.COMMIT_CURRENT,
  session: moveElementsSession
})

export default moveElementsFeature
