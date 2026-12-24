import type { Core } from '@asyra/core'
import { InputSystemEvents } from '@asyra/preset'
import type { SystemContextSnapshotWithDetail } from '@asyra/utils'
import type { cameraNavigation } from '../common-apis/camera-navigation.js'
import type { WheelInput } from '../common-apis/input-metadata.js'
import { MemberKeys } from '../domain/member.js'

function wheelInput(input: SystemContextSnapshotWithDetail) {
  return input.detail?.wheel as WheelInput | undefined
}

export function wheelNavigation(
  core: Pick<Core, 'defineFeature'>,
  navigation: Pick<ReturnType<typeof cameraNavigation>, 'pan' | 'zoom'>
) {
  const scroll = InputSystemEvents.INPUT_WHEEL_SCROLL

  core.defineFeature(MemberKeys.wheelZoom, scroll, {
    priority: 5,
    exclusive: true,

    execution(input) {
      const wheel = wheelInput(input)

      if (
        !wheel ||
        (!wheel.modifiers.ctrl && !wheel.modifiers.meta) ||
        !wheel.delta.y
      ) {
        return null
      }

      const amount = Math.max(-100, Math.min(100, wheel.delta.y))
      // Chromium encodes pinch as -100 * log(scale). Camera distance scales inversely.
      const sensitivity =
        wheel.modifiers.ctrl && wheel.deltaMode === 0 ? 0.01 : 0.002

      navigation.zoom(Math.exp(amount * sensitivity), wheel.point)

      return { zoomed: true }
    }
  })
  core.defineFeature(MemberKeys.wheelPan, scroll, {
    priority: 4,
    exclusive: false,

    execution(input) {
      const wheel = wheelInput(input)

      if (!wheel || wheel.modifiers.ctrl || wheel.modifiers.meta) {
        return null
      }

      navigation.pan(-wheel.delta.x, -wheel.delta.y)

      return { panned: true }
    }
  })
}
