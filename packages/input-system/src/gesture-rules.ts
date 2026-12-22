import {
  GestureKey,
  InputType,
  type GestureInput,
  type ModifierKeys,
  ModifierKeyList
} from '@asyra/utils'
import type { GestureOptions } from './gesture-recognizer.js'
import type { InputEventCombo } from './event-mappings.js'

export interface GestureRule {
  phase?: GestureInput['phase']
  /** Wheel swipes are opt-in and cannot specify a contact count. */
  device?: Exclude<GestureInput['device'], 'external'>
  contacts?: number
  direction?: GestureInput['direction']
  priority?: number
  /** Skip later matches of the same key and phase once admitted. */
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
      !['touch', 'pen', 'mouse', 'wheel'].includes(rule.device)) ||
    (rule?.device === 'wheel' &&
      (key !== GestureKey.SWIPE || rule.contacts !== undefined)) ||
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

export type GestureQuery = Pick<GestureInput, 'device'> & Partial<GestureInput>

/** Use the same filters before claiming a browser stream and when matching its samples. */
export function gestureMatches(
  { combo, contacts }: GestureBindings[number],
  { device, key, phase, direction, contacts: count }: GestureQuery,
  options: Required<GestureOptions>,
  modifiers?: ModifierKeys
) {
  const rule = combo.gesture

  if (
    (key && key !== combo.keys[0]) ||
    (phase && phase !== (rule?.phase ?? defaultPhase(combo.keys[0]))) ||
    (direction && rule?.direction && rule.direction !== direction) ||
    (modifiers && combo.modifiers?.some((modifier) => !modifiers[modifier]))
  ) {
    return false
  }

  const swipe =
    combo.keys[0] === GestureKey.SWIPE &&
    !rule?.device &&
    rule?.contacts === undefined

  if (device === 'external') {
    return swipe && !combo.modifiers?.length
  }

  if (device === 'wheel') {
    if (rule?.device !== 'wheel' && !(swipe && options.wheelSwipe !== 'off')) {
      return false
    }

    return (
      !modifiers ||
      ModifierKeyList.every(
        (modifier) =>
          !modifiers[modifier] || combo.modifiers?.includes(modifier)
      )
    )
  }

  if (rule?.device ? rule.device !== device : device === 'mouse') {
    return false
  }

  const required =
    swipe && device === 'touch' ? options.swipeContacts : contacts

  return count === undefined || count === required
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
