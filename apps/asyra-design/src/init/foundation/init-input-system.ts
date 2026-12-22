import { designInput } from '../../config/gestures'
import core from '../../contexts'

export const initInputSystem = () => {
  core.deps.inputSystem.configureGestures({ swipeContacts: 3 })

  return core.registerInputKeyCombinations(designInput())
}
