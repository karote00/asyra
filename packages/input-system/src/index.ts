import inputSystem, { InputSystem } from './input-system.js'
import { InputSystemRegistry } from './registry.js'
import { InputEventCombo } from './event-mappings.js'
import keyMap from './keymap.js'
import { initInputSystemSubscribe } from './subscribe.js'

initInputSystemSubscribe()

export { InputSystem, InputSystemRegistry, InputEventCombo, keyMap }
export type { CustomInput, MotionInput, InputSource } from '@asyra/utils'
export { requestInputAttachment } from './subscribe.js'
export default inputSystem
export type { GestureRule } from './gesture-rules.js'
export type { GestureOptions } from './gesture-recognizer.js'
export type { MotionSource } from './motion-source.js'
