import core from '@asyra/core'
import {
  type PositionData,
  type SystemContextSnapshot,
  type SystemContextSnapshotWithDetail,
  rectFromPoints
} from '@asyra/utils'

import { SessionCancelPolicies } from '@asyra/utils'
import {
  cursorApis,
  elementApis,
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
import {
  captureCanvasSelectionScope,
  resolveContainerChildAtClientPos
} from '../../controllers/canvas-hierarchy-target'

interface SelectionAPI {
  selectArea: typeof selectionApis.selectArea
  selectElements: typeof selectionApis.selectElements
  getSelectedIds: () => string[]
  clearSelection: () => void
  toggleSelection: (elementId: string) => void
  [key: string]: unknown
}

interface SelectionClickState {
  mode: 'click'
  [key: string]: unknown
}

interface SelectionAreaState {
  mode: 'area'
  dragStartClientPos: PositionData
  dragStartWorkspacePos: PositionData
  additive: boolean
  initialSelectionIds: string[]
  scope?: ReadonlySet<string> | null
  preview?: ReturnType<typeof selectionApis.beginAreaSelection>
  [key: string]: unknown
}

type SelectionSessionState = SelectionClickState | SelectionAreaState

const api: SelectionAPI = {
  selectArea: (...args) => {
    if (!systemContextApis.getPathEditingMode()) {
      selectionApis.selectArea(...args)
    }
  },

  selectElements: (...args) => {
    if (!systemContextApis.getPathEditingMode()) {
      selectionApis.selectElements(...args)
    }
  },

  getSelectedIds: () => selectionApis.getSelectedIds(),

  clearSelection: () => {
    if (!systemContextApis.getPathEditingMode()) {
      selectionApis.clearSelection()
    }
  },

  toggleSelection: (elementId: string) => {
    if (!systemContextApis.getPathEditingMode()) {
      selectionApis.toggleSelection(elementId)
    }
  }
}

const clearPathEditingIfSelectionChanged = () => {
  const pathEditingMode = systemContextApis.getPathEditingMode()

  if (!pathEditingMode) {
    return
  }

  const pathEditingVectorId = systemContextApis.getPathEditingVectorId()

  if (!pathEditingVectorId) {
    systemContextApis.exitPathEditingMode()

    return
  }

  const selectedIds = selectionApis.getSelectedIds()

  if (selectedIds.length === 1 && selectedIds[0] === pathEditingVectorId) {
    return
  }

  systemContextApis.exitPathEditingMode()
}

export const selectionFeature = core.defineFeature<
  SelectionAPI,
  SelectionSessionState
>(FeatureNames.SELECTION, InputSystemEvents.INPUT_DRAG, {
  priority: 5,
  exclusive: false,
  cancelPolicy: SessionCancelPolicies.COMMIT_CURRENT,
  api,
  session: {
    onStart: (snapshot: SystemContextSnapshot) => {
      const { primaryTool } = snapshot
      const mouse = {
        position: snapshot.mousePosition,
        down: snapshot.mouseDown
      }
      const pathEditingMode = systemContextApis.getPathEditingMode()

      if (primaryTool !== PrimaryToolType.SELECT || !mouse.down) {
        return null
      }

      // In path editing mode, keep focus on the current vector only.
      if (pathEditingMode) {
        return null
      }

      const hoveredElementId = snapshot.hoveredElementId

      systemContextApis.clearAreaSelection()

      if (hoveredElementId) {
        if (
          elementApis.isElementLocked(hoveredElementId) ||
          !elementApis.isElementVisible(hoveredElementId)
        ) {
          return null
        }

        transactionApis.runTransaction(() => {
          if (snapshot.keyShift) {
            api.toggleSelection(hoveredElementId)
          } else {
            api.selectElements([hoveredElementId])
          }

          clearPathEditingIfSelectionChanged()
        })

        return { mode: 'click' }
      }

      const dragStartWorkspacePos = elementApis.getMousePosInWorkspace(
        mouse.position
      )

      if (!dragStartWorkspacePos) {
        return null
      }

      return {
        mode: 'area',
        dragStartClientPos: mouse.position,
        dragStartWorkspacePos,
        additive: snapshot.keyShift,
        initialSelectionIds: snapshot.keyShift
          ? selectionApis.getSelectedIds()
          : []
      }
    },

    onUpdate: (
      snapshot: SystemContextSnapshot,
      state: SelectionSessionState
    ) => {
      if (state.mode !== 'area') {
        return
      }

      if (!snapshot.mouseDragging) {
        return
      }

      const hasMoved =
        state.preview ||
        elementApis.hasMovedBeyondThreshold(
          state.dragStartClientPos,
          snapshot.mousePosition,
          FEATURE_MOVEMENT_THRESHOLD.areaSelection
        )

      if (!hasMoved) {
        return
      }

      const currentWorkspacePos = elementApis.getMousePosInWorkspace(
        snapshot.mousePosition
      )

      if (!currentWorkspacePos) {
        return
      }

      if (state.scope === undefined) {
        state.scope = captureCanvasSelectionScope(
          state.additive ? state.initialSelectionIds : undefined
        )
      }

      if (!state.scope) {
        return
      }

      state.preview ??= selectionApis.beginAreaSelection(
        state.initialSelectionIds,
        state.scope
      )

      const selectionBounds = rectFromPoints(
        state.dragStartWorkspacePos,
        currentWorkspacePos
      )

      state.preview.update(
        selectionBounds,
        snapshot.keyMeta || snapshot.keyCtrl
      )

      systemContextApis.setAreaSelection({
        dragStart: state.dragStartWorkspacePos,
        dragCurrent: currentWorkspacePos,
        additive: state.additive
      })
    },

    onEnd: (
      snapshot: SystemContextSnapshotWithDetail,
      state: SelectionSessionState
    ) => {
      if (state.mode !== 'area') {
        return
      }

      systemContextApis.clearAreaSelection()

      if (state.preview) {
        state.preview.commit()
        clearPathEditingIfSelectionChanged()
      } else if (!snapshot.detail?.cancelled && !state.additive) {
        transactionApis.runTransaction(() => {
          api.selectElements([])
          clearPathEditingIfSelectionChanged()
        })
      }
    },

    onCancel: (_snapshot, state): undefined => {
      if (state.mode === 'area') {
        state.preview?.cancel()
      }

      systemContextApis.clearAreaSelection()
    }
  }
})

export default selectionFeature

export const selectContainerChildFeature = core.defineFeature(
  FeatureNames.SELECT_CONTAINER_CHILD,
  InputSystemEvents.INPUT_DOUBLE_CLICK,
  {
    priority: 100,
    exclusive: true,

    execution: (snapshot: SystemContextSnapshot) => {
      if (
        snapshot.primaryTool !== PrimaryToolType.SELECT ||
        snapshot.keyShift ||
        snapshot.keyMeta ||
        snapshot.keyCtrl ||
        snapshot.keyAlt ||
        systemContextApis.getPathEditingMode()
      ) {
        return null
      }

      const selectedIds = selectionApis.getSelectedIds()

      if (selectedIds.length !== 1) {
        return null
      }

      const containerId = selectedIds[0]
      const type = elementApis.getElementType(containerId)

      if (!type || !elementApis.isContainerType(type)) {
        return null
      }

      const childId = resolveContainerChildAtClientPos(
        containerId,
        snapshot.mousePosition
      )

      if (!childId) {
        return null
      }

      api.selectElements([childId])
      // The pointer can stay still after entering a new parent scope.
      systemContextApis.updateHoveredElementId(childId)

      // Consume this gesture; vector editing belongs to a later double-click.
      return { selectedElementId: childId }
    }
  }
)

export const clearElementSelectionFeature = core.defineFeature(
  FeatureNames.CLEAR_ELEMENT_SELECTION,
  InputSystemEvents.INPUT_SHORTCUT_CANCEL,
  {
    priority: 99,
    exclusive: true,

    execution: () => {
      if (systemContextApis.getPathEditingMode()) {
        return null
      }

      const selected = selectionApis.getSelectedIds()

      if (selected.length) {
        selectionApis.clearSelection({ undoable: false })
      }

      cursorApis.resetCanvasCursor()

      return selected.length ? { cancelled: true, selection: 'element' } : null
    }
  }
)
