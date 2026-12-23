import {
  gestureBindings,
  validateGesture,
  type GestureBindings
} from './gesture-rules.js'
import { InputType, MapRegistry, PointerKey } from '@asyra/utils'
import { InputEventCombo } from './event-mappings.js'

export class InputSystemRegistry {
  private mappings = new MapRegistry<string, InputEventCombo[]>()

  private defaults = new Map<string, InputEventCombo[]>()

  private readonly primaryMappings = new Set<string>()

  constructor(
    private readonly onGestures?: (bindings: GestureBindings) => void,
    private readonly onPrimaryChange?: (enabled: boolean) => void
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

    const hadPrimary = this.primaryMappings.size > 0
    let gestures = false

    for (const [eventName, combos] of entries) {
      this.mappings.register(eventName, combos)
      gestures ||= combos.some((combo) => combo.type === InputType.GESTURE)
      if (
        combos.some(
          (combo) =>
            combo.type === InputType.POINTER &&
            (combo.keys.includes(PointerKey.LEFT_MOUSE_DOWN) ||
              combo.keys.includes(PointerKey.LEFT_MOUSE_UP))
        )
      ) {
        this.primaryMappings.add(eventName)
      }
    }

    if (!hadPrimary && this.primaryMappings.size) {
      this.onPrimaryChange?.(true)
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
    if (this.primaryMappings.delete(eventName) && !this.primaryMappings.size) {
      this.onPrimaryChange?.(false)
    }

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
    this.primaryMappings.clear()
    this.onPrimaryChange?.(false)
    this.refreshGestures()
  }
}
