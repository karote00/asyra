import type { Render } from '@asyra/render'
import { requestInputAttachment, type InputSystem } from '@asyra/input-system'
import { InputSystemRawAPIs } from '../types/index.js'

export const createInputSystemAPIs = (
  inputSystem: InputSystem,
  render: Render
): InputSystemRawAPIs => {
  return {
    setupInputSystem(
      watchedElement?: HTMLElement,
      keyboardTarget?: HTMLElement
    ) {
      if (watchedElement) {
        requestInputAttachment(
          inputSystem,
          watchedElement,
          render.interactionOwner,
          keyboardTarget
        )
      }
    }
  }
}
