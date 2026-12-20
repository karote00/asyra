import type { Core } from '@asyra/core'
import { GestureKey, InputType, PointerKey } from '@asyra/utils'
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
    [CAMERA_GESTURE_INPUT]: [
      {
        type: InputType.GESTURE,
        keys: [GestureKey.PAN],

        callback(raw) {
          controller.pan(raw.pointer.deltaX, raw.pointer.deltaY)
        }
      },
      {
        type: InputType.GESTURE,
        keys: [GestureKey.PINCH],

        callback(raw) {
          const rect = core.getCanvasBounds()

          if (!rect || !raw.gesture) {
            return false
          }

          controller.zoom(controller.get('zoom') * raw.gesture.scale, {
            x: raw.pointer.clientX - rect.left,
            y: raw.pointer.clientY - rect.top
          })
        }
      }
    ]
  }
}
