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

export const gestureKeys = new Set<string>(Object.values(GestureKey))
const swipeKeys = {
  left: GestureKey.SWIPE_LEFT,
  right: GestureKey.SWIPE_RIGHT,
  up: GestureKey.SWIPE_UP,
  down: GestureKey.SWIPE_DOWN
} as const

// A swipe reports the movement and its direction as independent operations.
export function swipeOperations(
  direction: NonNullable<GestureInput['direction']>
) {
  return [GestureKey.SWIPE, swipeKeys[direction]]
}

const swipes = new Set<string>([GestureKey.SWIPE, ...Object.values(swipeKeys)])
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
    !gestureKeys.has(key) ||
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
      (!swipes.has(key) || rule.contacts !== undefined)) ||
    (rule?.device && rule.device !== 'touch' && contacts !== 1) ||
    (rule?.direction !== undefined &&
      (key !== GestureKey.SWIPE ||
        !Object.hasOwn(swipeKeys, rule.direction))) ||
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

// Contact count is surface policy. Zero means the source has no contact IDs.
export function sourceContacts(
  combo: InputEventCombo,
  device: GestureInput['device'],
  options: Required<GestureOptions>
) {
  const [key] = combo.keys
  const rule = combo.gesture
  const count = rule?.contacts ?? defaultContacts(key)

  if (rule?.device) {
    if (rule.device !== device) {
      return
    }

    return device === 'wheel' ? 0 : count
  }

  const shared = swipes.has(key) && rule?.contacts === undefined

  switch (device) {
    case 'touch':
      return shared ? options.swipeContacts : count
    case 'pen':
      return count === 1 ? 1 : undefined
    case 'wheel':
      return shared && options.wheelSwipe !== 'off' ? 0 : undefined
    case 'external':
      return shared ? 0 : undefined
  }
}

// Restrict an already matched key using only the declared sample properties.
// A partial wheel stroke has no position snapshot or completed distance yet.
export function acceptsMeasurement(
  combo: InputEventCombo,
  sample: Pick<GestureInput, 'phase' | 'direction' | 'device' | 'contacts'>,
  options: Required<GestureOptions>
) {
  const { phase = defaultPhase(combo.keys[0]), direction } = combo.gesture ?? {}

  return (
    sample.phase === phase &&
    (direction === undefined || direction === sample.direction) &&
    sourceContacts(combo, sample.device, options) === sample.contacts
  )
}
