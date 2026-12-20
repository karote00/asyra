import { InputType, MapRegistry, PointerKey } from '@asyra/utils'
import { InputEventCombo } from './event-mappings.js'

export class InputSystemRegistry {
  private mappings = new MapRegistry<string, InputEventCombo[]>()

  private readonly primaryMappings = new Set<string>()

  constructor(private readonly onPrimaryChange?: (enabled: boolean) => void) {}

  /**
   * Register input event combinations for a given event name
   * @param eventName - The event name to trigger
   * @param combos - Array of input combinations that trigger this event
   */
  register(eventName: string, combos: InputEventCombo[]): void {
    for (const combo of combos) {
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

    this.mappings.register(eventName, combos, {
      duplicateErrorMessage: `Input event "${eventName}" is already registered`
    })

    if (
      combos.some(
        (combo) =>
          combo.type === InputType.POINTER &&
          (combo.keys.includes(PointerKey.LEFT_MOUSE_DOWN) ||
            combo.keys.includes(PointerKey.LEFT_MOUSE_UP))
      )
    ) {
      this.primaryMappings.add(eventName)
      if (this.primaryMappings.size === 1) {
        this.onPrimaryChange?.(true)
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
    for (const [eventName, combos] of Object.entries(combinations)) {
      this.register(eventName, combos)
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
    this.mappings.delete(eventName)
    if (this.primaryMappings.delete(eventName) && !this.primaryMappings.size) {
      this.onPrimaryChange?.(false)
    }
  }

  /**
   * Clear all registered events
   */
  clear(): void {
    this.mappings.clear()
    this.primaryMappings.clear()
    this.onPrimaryChange?.(false)
  }
}
