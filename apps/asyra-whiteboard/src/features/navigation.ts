import type { Core } from '@asyra/core'
import type { SystemContextSnapshotWithDetail } from '@asyra/utils'
import type { BoardController } from '../controllers/board'
import {
  NAVIGATION_FEATURE,
  NAVIGATION_INPUT,
  navigationCombinations,
  type NavigationInput
} from '../config/navigation'

export function registerBoardNavigation(
  core: Core,
  controller: BoardController,
  scope: HTMLElement
) {
  core.defineFeature(NAVIGATION_FEATURE, NAVIGATION_INPUT, {
    priority: 5,
    exclusive: true,
    executionMode: 'immediate',

    execution(snapshot: SystemContextSnapshotWithDetail) {
      const input = snapshot.detail?.navigation as NavigationInput | undefined

      if (!input) {
        return null
      }

      if (input.zoom) {
        controller.zoom(
          controller.get('zoom') * Math.exp(-input.delta.y * 0.001),
          input.point
        )
      } else {
        controller.pan(-input.delta.x, -input.delta.y)
      }

      return { navigation: input }
    }
  })

  return core.registerInputKeyCombinations(navigationCombinations(scope))
}
