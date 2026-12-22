import { InputType, MapRegistry } from '@asyra/utils'
import type { GestureOptions } from './gesture-recognizer.js'
import { expandGesture, validateGesture } from './gesture-rules.js'
import type { InputEventCombo } from './event-mappings.js'

export class InputSystemRegistry {
  private mappings = new MapRegistry<string, InputEventCombo[]>()

  private defaults = new Map<string, InputEventCombo[]>()

  constructor(private readonly onChange?: () => void) {}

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
    this.onChange?.()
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

    for (const [eventName, combos] of entries) {
      this.mappings.register(eventName, combos)
    }

    this.onChange?.()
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
    this.defaults.delete(eventName)
    if (this.mappings.delete(eventName)) {
      this.onChange?.()
    }
  }

  /**
   * Clear all registered events
   */
  clear(): void {
    this.mappings.clear()
    this.defaults.clear()
    this.onChange?.()
  }
}

export interface Binding {
  name: string
  combo: InputEventCombo
  keys: string[]
  priority: number
  exclusive: boolean
}

/** Resolve shortcut defaults only when registration or input settings change. */
export function compileCombinations(
  registry: InputSystemRegistry,
  options: Required<GestureOptions>
) {
  const next = new Map<InputType, Binding[]>()

  for (const name of registry.getEventNames()) {
    for (const combo of registry.getCombinations(name) ?? []) {
      const { type, gesture } = combo
      const list = next.get(type) ?? []
      const alternatives =
        type === InputType.GESTURE
          ? expandGesture(combo, options)
          : [combo.keys]

      for (const keys of alternatives) {
        list.push({
          name,
          combo,
          keys,
          priority: gesture?.priority ?? 0,
          exclusive: gesture?.exclusive ?? false
        })
      }

      next.set(type, list)
    }
  }

  for (const list of next.values()) {
    list.sort((a, b) => b.priority - a.priority)
  }

  return next
}
