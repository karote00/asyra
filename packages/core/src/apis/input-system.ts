import type { InputSystem } from '@asyra/input-system'
import { InputSystemRawAPIs } from '../types/index.js'

export const createInputSystemAPIs = (
  inputSystem: InputSystem
): InputSystemRawAPIs => {
  return {
    setupInputSystem(watchedElement?: HTMLElement) {
      if (watchedElement) {
        inputSystem.switchWatchedElement(watchedElement)
      }
    }
  }
}
