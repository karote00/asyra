import core from '@asyra/core'
import { EventTypes } from '@asyra/reactive-events'
import type { RenderPointerPayload, SystemContextSnapshot } from '@asyra/utils'
import { systemContextApis } from '../../common-apis'
import { FeatureNames, InputSystemEvents } from '../../constants'
import {
  publishHoverTarget,
  refreshHoverAtPointer
} from '../../controllers/hover-target'

/**
 * Hover Element Feature
 * Coordinates hover state across the system.
 *
 * This feature now relies exclusively on renderer feedback (render.* events)
 * for precise, geometry-aware hover detection.
 */
export const hoverElementFeature = core.defineFeature(
  FeatureNames.HOVER_ELEMENT,
  InputSystemEvents.INPUT_MOUSE_MOVE,
  {
    api: {
      setHoveredElementId: (id: string | null) => {
        const editing = systemContextApis.getPathEditingVectorId()

        if (!editing || id === editing || id === null) {
          systemContextApis.updateHoveredElementId(id)
        }
      },

      refreshHoverAtPointer
    },
    priority: 0,
    exclusive: false,

    execution: (snapshot: SystemContextSnapshot) => {
      if (snapshot.mouseDown) {
        return null
      }

      return refreshHoverAtPointer(snapshot)
    }
  }
)

/**
 * Passive Render Hover - Precise hit testing from Pixi.js
 * Triggered automatically by the feature system for 'render.*' events.
 */
export const hoverElementRenderHoverFeature = core.defineFeature(
  FeatureNames.HOVER_ELEMENT + '.render.hover',
  EventTypes.POINTER_HOVER,
  {
    priority: 10,
    exclusive: false,

    execution: (snapshot: SystemContextSnapshot) => {
      if (snapshot.mouseDown) {
        return null
      }

      const payload = (snapshot.detail ?? snapshot.payload) as
        RenderPointerPayload | undefined

      if (payload?.targetKind && payload.targetKind !== 'element') {
        return null
      }

      const rawElementId = payload?.elementId ?? null

      return publishHoverTarget(rawElementId, snapshot)
    }
  }
)

/**
 * Passive Render Leave - Precise hit testing from Pixi.js
 * Triggered automatically by the feature system for 'render.*' events.
 */
export const hoverElementRenderLeaveFeature = core.defineFeature(
  FeatureNames.HOVER_ELEMENT + '.render.leave',
  EventTypes.POINTER_LEAVE,
  {
    priority: 10,
    exclusive: false,

    execution: (snapshot) => {
      if (snapshot.mouseDown) {
        return null
      }

      const payload = (snapshot.detail ?? snapshot.payload) as
        RenderPointerPayload | undefined

      if (payload?.targetKind && payload.targetKind !== 'element') {
        return null
      }

      systemContextApis.updateHoveredElementId(null)

      return { hoveredId: null }
    }
  }
)
