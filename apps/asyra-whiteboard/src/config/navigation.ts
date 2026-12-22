import type { Core } from '@asyra/core'
import { cameraGestureCombinations } from '@asyra/preset'
import { InputType, PointerKey } from '@asyra/utils'
import type { Point } from '../domain/model'

export const MAX_ZOOM = 8

export const CAMERA_GESTURE_INPUT = 'board-camera-gesture'
export const NAVIGATION_INPUT = 'board-navigation-input'
export const NAVIGATION_FEATURE = 'board-navigation'

export interface NavigationInput {
  point: Point
  delta: Point
  zoom: boolean
}

export function navigationCombinations(
  scope: HTMLElement
): Parameters<Core['registerInputKeyCombinations']>[0] {
  return {
    [NAVIGATION_INPUT]: [
      {
        type: InputType.WHEEL,
        keys: [PointerKey.WHEEL],

        callback(raw) {
          if (!scope.isConnected) {
            return false
          }

          const rect = scope.getBoundingClientRect()
          const { clientX, clientY, deltaX, deltaY } = raw.pointer

          raw.detail = {
            navigation: {
              point: { x: clientX - rect.left, y: clientY - rect.top },
              delta: { x: deltaX, y: deltaY },
              zoom: raw.modifiers.ctrl || raw.modifiers.meta
            } satisfies NavigationInput
          }
        }
      }
    ]
  }
}

// Both changes can occur in the same sample. Apply them to the board camera
// together, without submitting overlapping immediate wheel commands.
export function boardGestures(
  core: Core,
  controller: {
    pan(dx: number, dy: number): void
    zoom(scale: number, anchor: Point): void
    get(key: 'zoom'): number
  }
): Parameters<Core['registerInputKeyCombinations']>[0] {
  return {
    [CAMERA_GESTURE_INPUT]: cameraGestureCombinations((raw) => {
      const { deltaX, deltaY, clientX, clientY } = raw.pointer
      const translated = Boolean(deltaX || deltaY)

      if (translated) {
        controller.pan(deltaX, deltaY)
      }

      if (!raw.gesture || raw.gesture.scale === 1) {
        return translated
      }

      const rect = core.getCanvasBounds()

      if (!rect) {
        return translated
      }

      controller.zoom(controller.get('zoom') * raw.gesture.scale, {
        x: clientX - rect.left,
        y: clientY - rect.top
      })

      return true
    })
  }
}
