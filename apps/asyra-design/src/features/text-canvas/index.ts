import core from '@asyra/core'
import { defaultPrimaryTool } from '../../workspace-features'

import {
  rectFromPoints,
  type SystemContextSnapshot,
  type SystemContextSnapshotWithDetail
} from '@asyra/utils'
import { TEXT_COMPONENT_TYPE, TextSizing } from '@asyra/preset'
import {
  elementApis,
  selectionApis,
  systemContextApis,
  viewportApis
} from '../../common-apis'
import { textCanvasApis } from '../../common-apis/text-canvas'
import {
  FeatureNames,
  InputSystemEvents,
  PrimaryToolType,
  FEATURE_MOVEMENT_THRESHOLD
} from '../../constants'

export const textCanvasFeature = core.defineFeature(
  FeatureNames.EDIT_TEXT,
  InputSystemEvents.INPUT_DOUBLE_CLICK,
  {
    priority: 110,
    exclusive: true,
    api: {
      editSelected: () => {
        if (systemContextApis.getPathEditingMode()) {
          return
        }

        const ids = selectionApis.getSelectedIds()

        if (ids.length === 1) {
          textCanvasApis.beginEdit(ids[0])
        }
      },

      finish: textCanvasApis.finish,

      cancel: () => {
        textCanvasApis.cancel()
        systemContextApis.switchPrimaryTool(defaultPrimaryTool)
      }
    },

    execution: (snapshot: SystemContextSnapshot) => {
      if (
        snapshot.primaryTool !== PrimaryToolType.SELECT ||
        systemContextApis.getPathEditingMode() ||
        snapshot.keyMeta ||
        snapshot.keyCtrl ||
        snapshot.keyShift ||
        snapshot.keyAlt
      ) {
        return null
      }

      const id = snapshot.hoveredElementId

      if (!id || elementApis.getElementType(id) !== TEXT_COMPONENT_TYPE) {
        return null
      }

      const selected = selectionApis.getSelectedIds()

      if (selected.length !== 1 || selected[0] !== id) {
        return null
      }

      textCanvasApis.beginEdit(id)

      return textCanvasApis.getSnapshot() ? { elementId: id } : null
    }
  }
)

export const createTextFeature = core.defineFeature(
  FeatureNames.CREATE_TEXT,
  InputSystemEvents.INPUT_DRAG,
  {
    priority: 20,
    exclusive: true,
    session: {
      onStart: (snapshot: SystemContextSnapshot) => {
        if (snapshot.primaryTool !== PrimaryToolType.TEXT) {
          return null
        }

        const position = elementApis.getMousePosInWorkspace(
          snapshot.mousePosition
        )

        if (!position) {
          return null
        }

        return { position, clientPosition: { ...snapshot.mousePosition } }
      },

      onEnd: (snapshot: SystemContextSnapshotWithDetail, state) => {
        if (snapshot.detail?.cancelled) {
          return
        }

        const position = elementApis.getMousePosInWorkspace(
          snapshot.mousePosition
        )

        if (!position) {
          return
        }

        const dragged = elementApis.hasMovedBeyondThreshold(
          state.clientPosition,
          snapshot.mousePosition,
          FEATURE_MOVEMENT_THRESHOLD.createElement
        )
        let bounds = { ...state.position, width: 1, height: 1 }

        if (dragged) {
          const rectangle = rectFromPoints(state.position, position)
          const minimum = 4 / viewportApis.getScale()

          bounds = {
            ...rectangle,
            width: Math.max(minimum, rectangle.width),
            height: Math.max(minimum, rectangle.height)
          }
        }

        textCanvasApis.beginCreate(
          bounds,
          dragged ? TextSizing.AUTO_HEIGHT : TextSizing.AUTO_WIDTH
        )
      },

      onCancel: (): undefined => {
        textCanvasApis.cancel()
      }
    }
  }
)

export const cancelTextToolFeature = core.defineFeature(
  FeatureNames.CANCEL_TEXT,
  InputSystemEvents.INPUT_SHORTCUT_CANCEL,
  {
    priority: 110,
    exclusive: true,

    execution: (snapshot: SystemContextSnapshot) => {
      if (snapshot.primaryTool !== PrimaryToolType.TEXT) {
        return null
      }

      textCanvasApis.cancel()
      systemContextApis.switchPrimaryTool(defaultPrimaryTool)

      return { cancelled: true }
    }
  }
)
