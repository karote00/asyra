import { GestureKey, InputType, type GestureInput } from '@asyra/utils'
import type { InputEventCombo } from './event-mappings.js'

export interface GestureRule {
  phase?: GestureInput['phase']
  device?: GestureInput['device']
  contacts?: number
  direction?: GestureInput['direction']
  priority?: number
  /** Stop later mappings for this phase once admitted. */
  exclusive?: boolean
}

const keys = new Set<string>(Object.values(GestureKey))
const continuous = new Set<string>([
  GestureKey.DRAG,
  GestureKey.PAN,
  GestureKey.PINCH,
  GestureKey.ROTATE
])

export function validateGesture(combo: InputEventCombo) {
  const rule = combo.gesture
  const [key] = combo.keys
  const contacts = rule?.contacts ?? defaultContacts(key)
  const phase = rule?.phase ?? defaultPhase(key)

  if (
    combo.type !== InputType.GESTURE ||
    combo.keys.length !== 1 ||
    !keys.has(key) ||
    combo.keyboardMode ||
    combo.dragThreshold !== undefined ||
    !Number.isInteger(contacts) ||
    contacts < 1 ||
    contacts > 5 ||
    ((key === GestureKey.PINCH || key === GestureKey.ROTATE) &&
      contacts !== 2) ||
    (rule?.device !== undefined &&
      !['touch', 'pen', 'mouse'].includes(rule.device)) ||
    (rule?.device && rule.device !== 'touch' && contacts !== 1) ||
    (rule?.direction !== undefined &&
      (key !== GestureKey.SWIPE ||
        !['left', 'right', 'up', 'down'].includes(rule.direction))) ||
    (continuous.has(key)
      ? !['start', 'update', 'end'].includes(phase)
      : phase !== 'trigger') ||
    (rule?.exclusive !== undefined && typeof rule.exclusive !== 'boolean') ||
    !Number.isFinite(rule?.priority ?? 0)
  ) {
    throw new TypeError('Invalid gesture combination')
  }
}

function defaultContacts(key: string) {
  return key === GestureKey.PAN ||
    key === GestureKey.PINCH ||
    key === GestureKey.ROTATE
    ? 2
    : 1
}

function defaultPhase(key: string) {
  return continuous.has(key) ? 'update' : 'trigger'
}

export function gestureMatches(combo: InputEventCombo, sample: GestureInput) {
  const rule = combo.gesture

  return (
    combo.keys[0] === sample.key &&
    (rule?.phase ?? defaultPhase(sample.key)) === sample.phase &&
    (rule?.contacts ?? defaultContacts(sample.key)) === sample.contacts &&
    (rule?.device
      ? rule.device === sample.device
      : sample.device !== 'mouse') &&
    (!rule?.direction || rule.direction === sample.direction)
  )
}

export function gestureBindings(mappings: [string, InputEventCombo[]][]) {
  return mappings
    .flatMap(([name, combinations]) =>
      combinations
        .filter((combo) => combo.type === InputType.GESTURE)
        .map((combo) => ({
          name,
          combo,
          contacts: combo.gesture?.contacts ?? defaultContacts(combo.keys[0])
        }))
    )
    .sort(
      (a, b) =>
        (b.combo.gesture?.priority ?? 0) - (a.combo.gesture?.priority ?? 0)
    )
}

export type GestureBindings = ReturnType<typeof gestureBindings>
