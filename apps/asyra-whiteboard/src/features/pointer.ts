import type { Core } from '@asyra/core'
import type { SystemContextSnapshotWithDetail } from '@asyra/utils'
import type { BoardController } from '../controllers/board'
import type { PointerIntent } from './interaction'
import {
  HOVER_FEATURE,
  HOVER_INPUT,
  EDIT_FEATURE,
  EDIT_INPUT,
  pointerCombinations
} from '../config/pointer'

export function registerBoardPointer(
  core: Core,
  controller: BoardController,
  scope: HTMLElement
) {
  core.defineFeature(HOVER_FEATURE, HOVER_INPUT, {
    priority: 0,
    exclusive: false,

    execution(snapshot: SystemContextSnapshotWithDetail) {
      const input = snapshot.detail?.pointerIntent as PointerIntent | undefined

      if (input?.kind === 'canvas' && !input.pan) {
        controller.hover(input.screen)
      }

      return null
    }
  })

  core.defineFeature(EDIT_FEATURE, EDIT_INPUT, {
    priority: 20,
    exclusive: true,

    execution(snapshot: SystemContextSnapshotWithDetail) {
      const input = snapshot.detail?.pointerIntent as PointerIntent | undefined

      if (input?.kind === 'canvas' || input?.kind === 'segment') {
        controller.edit(input.screen)
      } else if (input?.kind === 'label') {
        controller.edit()
      }

      return null
    }
  })
  const release = core.registerInputKeyCombinations(
    pointerCombinations(scope, () => controller.get('panning'))
  )

  const cancel = () => {
    void controller.cancelInteraction().catch(() => undefined)
  }

  const lostCapture = (event: PointerEvent) => {
    if (event.buttons !== 0) {
      cancel()
    }
  }

  scope.addEventListener('pointercancel', cancel)
  scope.addEventListener('lostpointercapture', lostCapture)
  scope.ownerDocument.defaultView?.addEventListener('blur', cancel)

  return () => {
    release()
    scope.removeEventListener('pointercancel', cancel)
    scope.removeEventListener('lostpointercapture', lostCapture)
    scope.ownerDocument.defaultView?.removeEventListener('blur', cancel)
  }
}
