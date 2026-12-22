import { designInput } from '../../config/gestures'
import core from '../../contexts'

export const initInputSystem = () => {
  core.configureInputGestures({ swipeContacts: 3 })

  return core.registerInputKeyCombinations(designInput())
}
