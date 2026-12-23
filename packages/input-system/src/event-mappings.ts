import type { GestureRule } from './gesture-rules.js'
import { InputType, KeyboardKey, ModifierKey, DetailType } from '@asyra/utils'
import type { RawInputEvent } from '@asyra/utils'

/** Recognized input tokens. The registered combination owns the event and detail. */
export interface CustomInput {
  readonly type: InputType
  readonly keys: readonly string[]
}

/**
 * Defines a single input combination that can trigger an event.
 *
 * This interface is part of the framework's type system. Users create instances
 * of this type and register them with the InputSystemRegistry.
 *
 * @example Keyboard shortcut
 * const combo: InputEventCombo = {
 *   type: InputType.KEYBOARD,
 *   keys: [keyMap.keys.KeyZ],
 *   modifiers: [ModifierKey.META]
 * }
 *
 * @example Mouse drag
 * const combo: InputEventCombo = {
 *   type: InputType.POINTER,
 *   keys: [PointerKey.LEFT_MOUSE_DOWN]
 * }
 *
 * @example With callback to update system context
 * const combo: InputEventCombo = {
 *   type: InputType.POINTER,
 *   keys: [PointerKey.LEFT_MOUSE_DOWN],
 *   callback: (raw: RawInputEvent) => {
 *     core.setSystemProperty('mousePosition', { x: raw.pointer.clientX, y: raw.pointer.clientY })
 *   }
 * }
 *
 * @example Custom device
 * const combo: InputEventCombo = {
 *   type: 'voice.command',  // Custom InputType
 *   keys: ['create rectangle']
 * }
 */
export interface InputEventCombo {
  type: InputType
  keys: KeyboardKey[]
  modifiers?: ModifierKey[]
  gesture?: GestureRule
  /**
   * Keyboard-only held observation: keys are alternatives, not an exact chord.
   * Reports down/up/cancel with live modifiers; callback owns modifier admission.
   * `modifiers` is a chord-mode filter and is not applied in held mode.
   */
  keyboardMode?: 'held'
  /** CSS pixels from press. Once reached, all remaining moves are delivered. */
  dragThreshold?: number
  detail?: DetailType
  /** Return false to ignore this input before dispatch; policy belongs to the caller. */
  callback?: ((raw: RawInputEvent) => void) | ((raw: RawInputEvent) => boolean)
}
