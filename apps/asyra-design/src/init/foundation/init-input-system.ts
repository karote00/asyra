import { designInput } from '../../config/gestures'
import core from '../../contexts'

export const initInputSystem = () => {
  return core.registerInputKeyCombinations(designInput())
}
