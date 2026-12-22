import {
  gestureBindings,
  gestureMatches,
  validateGesture,
  type GestureBindings,
  type GestureQuery
} from './gesture-rules.js'
import type { GestureOptions } from './gesture-recognizer.js'
import keyMap from './keymap.js'
import { CLICK_THRESHOLD } from './constants.js'
import {
  InputType,
  MapRegistry,
  arrEqual,
  type RawInputEvent,
  type GestureInput,
  type ModifierKeys
} from '@asyra/utils'
import { InputEventCombo } from './event-mappings.js'

interface ContactBinding {
  query: GestureQuery
  modifiers: ModifierKeys
  controller: AbortController
}

// A contact may outlive a combination. Removing it releases only its
// signal, without editing the measurements or other gesture bindings.
export class ContactBindings {
  private readonly tracked = new Map<
    AbortSignal,
    Map<GestureInput['key'], ContactBinding>
  >()

  signal(source: AbortSignal, gesture: GestureInput, modifiers: ModifierKeys) {
    let keys = this.tracked.get(source)

    if (!keys) {
      keys = new Map()
      this.tracked.set(source, keys)
      source.addEventListener(
        'abort',
        () => {
          const bindings = this.tracked.get(source)

          this.release(source)
          bindings?.forEach(({ controller }) => controller.abort())
        },
        { once: true }
      )
    }

    let binding = keys.get(gesture.key)

    if (!binding) {
      const { key, device, contacts, phase } = gesture

      binding = {
        query: { key, device, contacts, phase },
        modifiers,
        controller: new AbortController()
      }
      keys.set(gesture.key, binding)
    }

    return binding.controller.signal
  }

  release(source: AbortSignal) {
    this.tracked.delete(source)
  }

  refresh(bindings: GestureBindings, options: Required<GestureOptions>) {
    for (const keys of this.tracked.values()) {
      for (const [key, { query, modifiers, controller }] of keys) {
        if (
          !bindings.some((binding) =>
            gestureMatches(binding, query, options, modifiers)
          )
        ) {
          keys.delete(key)
          controller.abort()
        }
      }
    }
  }
}

export class InputSystemRegistry {
  private mappings = new MapRegistry<string, InputEventCombo[]>()

  private defaults = new Map<string, InputEventCombo[]>()

  constructor(
    private readonly onGestures?: (bindings: GestureBindings) => void
  ) {}

  private refreshGestures() {
    this.onGestures?.(gestureBindings(this.mappings.entries()))
  }

  /** Replace only the gesture rules of one event. Omit rules to restore its defaults. */
  setGestureBindings(eventName: string, rules?: InputEventCombo[]) {
    const current = this.mappings.get(eventName)

    if (!current) {
      throw new Error('Unknown input event: ' + eventName)
    }

    rules?.forEach(validateGesture)
    const original = this.defaults.get(eventName) ?? current

    if (rules) {
      this.defaults.set(eventName, original)
    } else {
      this.defaults.delete(eventName)
    }

    const next = rules
      ? [
          ...original.filter((combo) => combo.type !== InputType.GESTURE),
          ...rules
        ]
      : original

    this.mappings.set(eventName, next)
    this.refreshGestures()
  }

  /**
   * Register input event combinations for a given event name
   * @param eventName - The event name to trigger
   * @param combos - Array of input combinations that trigger this event
   */
  register(eventName: string, combos: InputEventCombo[]): void {
    this.registerKeyCombinations({ [eventName]: combos })
  }

  private validate(eventName: string, combos: InputEventCombo[]) {
    if (this.mappings.has(eventName)) {
      throw new Error(`Input event "${eventName}" is already registered`)
    }

    for (const combo of combos) {
      if (combo.type === InputType.GESTURE || combo.gesture) {
        validateGesture(combo)
      }

      if (
        combo.dragThreshold !== undefined &&
        (combo.type !== InputType.POINTER ||
          !Number.isFinite(combo.dragThreshold) ||
          combo.dragThreshold < 0)
      ) {
        throw new RangeError(
          'Pointer drag threshold must be finite and nonnegative'
        )
      }
    }
  }

  /**
   * Register multiple events from a config object
   * @param combinations - Config object with event names as keys
   */
  registerKeyCombinations(
    combinations: Record<string, InputEventCombo[]>
  ): void {
    const entries = Object.entries(combinations)

    for (const [eventName, combos] of entries) {
      this.validate(eventName, combos)
    }

    let gestures = false

    for (const [eventName, combos] of entries) {
      this.mappings.register(eventName, combos)
      gestures ||= combos.some((combo) => combo.type === InputType.GESTURE)
    }

    if (gestures) {
      this.refreshGestures()
    }
  }

  /**
   * Get all registered event names
   */
  getEventNames(): string[] {
    return this.mappings.keys()
  }

  getKeyboardBindings() {
    return this.mappings.entries().flatMap(([eventName, combos]) =>
      combos
        .filter((combo) => combo.type === InputType.KEYBOARD)
        .map((combo) => ({
          eventName,
          keys: [...combo.keys],
          modifiers: [...(combo.modifiers ?? [])],
          mode: combo.keyboardMode ?? 'chord'
        }))
    )
  }

  /**
   * Get combinations for a specific event
   * @param eventName - The event name
   * @returns Array of input combinations, or undefined if not found
   */
  getCombinations(eventName: string): InputEventCombo[] | undefined {
    return this.mappings.get(eventName)
  }

  /**
   * Check if an event is registered
   * @param eventName - The event name to check
   */
  hasEvent(eventName: string): boolean {
    return this.mappings.has(eventName)
  }

  /**
   * Remove an event registration
   * @param eventName - The event name to remove
   */
  unregister(eventName: string): void {
    const gestures = this.mappings
      .get(eventName)
      ?.some((combo) => combo.type === InputType.GESTURE)

    this.defaults.delete(eventName)
    this.mappings.delete(eventName)
    if (gestures) {
      this.refreshGestures()
    }
  }

  /**
   * Clear all registered events
   */
  clear(): void {
    this.mappings.clear()
    this.defaults.clear()
    this.refreshGestures()
  }
}

export type InputState = Omit<RawInputEvent, 'gesture'> & {
  gesture?: Omit<GestureInput, 'key'>
}

export function* matchingCombinations(
  registry: InputSystemRegistry,
  raw: InputState,
  {
    bindings,
    options,
    dragDistance,
    press,
    changedKey
  }: {
    bindings: GestureBindings
    options: Required<GestureOptions>
    dragDistance?: number
    press?: ModifierKeys
    changedKey?: string
  }
) {
  const { gesture, keyboard, keys, type, modifiers } = raw

  if (gesture) {
    for (const binding of bindings) {
      if (raw.pointer.signal?.aborted) {
        return
      }

      // A previous callback may have removed a later alternative.
      if (!registry.getCombinations(binding.name)?.includes(binding.combo)) {
        continue
      }

      if (
        keys.includes(binding.combo.keys[0]) &&
        gestureMatches(binding, gesture, options, press ?? modifiers)
      ) {
        yield binding
      }
    }

    return
  }

  const modifier =
    changedKey && keyMap.isModifierKeys(changedKey)
      ? (changedKey.toLowerCase() as keyof ModifierKeys)
      : undefined

  for (const name of registry.getEventNames()) {
    for (const combo of registry.getCombinations(name) ?? []) {
      if (type !== combo.type) {
        continue
      }

      if (keyboard) {
        if (
          combo.keyboardMode === 'held' &&
          combo.keys.some(
            (candidate) =>
              candidate === keyboard.changedKey ||
              ((keyboard.phase === 'cancel' || modifier) &&
                keys.includes(candidate))
          )
        ) {
          yield { name, combo }
        }

        continue
      }

      if (
        combo.keyboardMode === 'held' ||
        (modifier && !combo.modifiers?.includes(modifier)) ||
        (dragDistance !== undefined &&
          dragDistance < (combo.dragThreshold ?? CLICK_THRESHOLD)) ||
        !arrEqual(keys, combo.keys) ||
        combo.modifiers?.some((modifier) => !modifiers[modifier])
      ) {
        continue
      }

      yield { name, combo }
    }
  }
}
