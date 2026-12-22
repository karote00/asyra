import { GestureKey, InputType, type GestureInput } from '@asyra/utils'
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

// Resolve the public shorthand at registration. The device sends one exact
// chord for each measured change, including simultaneous pan and pinch.
export function contactKeys(
  key: string,
  phase: GestureInput['phase'],
  device: GestureInput['device'],
  contacts: number,
  direction?: GestureInput['direction']
) {
  return [
    device,
    String(contacts),
    key,
    phase,
    ...(direction ? [direction] : [])
  ]
}

export function expandGesture(
  combo: InputEventCombo,
  options: Required<GestureOptions>
) {
  const [key] = combo.keys
  const {
    device,
    contacts,
    direction,
    phase = defaultPhase(key)
  } = combo.gesture ?? {}
  const swipe = key === GestureKey.SWIPE
  const count = contacts ?? defaultContacts(key)
  const sources: [GestureInput['device'], number][] = []

  if (device) {
    sources.push([device, device === 'wheel' ? 0 : count])
  } else {
    const shared = swipe && contacts === undefined

    sources.push(['touch', shared ? options.swipeContacts : count])
    if (count === 1) {
      sources.push(['pen', 1])
    }

    if (shared) {
      sources.push(['external', 0])
      if (options.wheelSwipe !== 'off') {
        sources.push(['wheel', 0])
      }
    }
  }

  const directions =
    swipe && !direction
      ? (['left', 'right', 'up', 'down'] as const)
      : [direction]

  return sources.flatMap(([source, size]) =>
    directions.map((value) => contactKeys(key, phase, source, size, value))
  )
}
