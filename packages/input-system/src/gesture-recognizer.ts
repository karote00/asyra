import {
  GestureKey,
  ModifierKeyList,
  type ModifierKey,
  type GestureInput,
  type InputSource
} from '@asyra/utils'
import { swipeDirection, swipeKeys } from './motion-source.js'
import { CLICK_THRESHOLD } from './constants.js'

type Positions = Map<number, PointerEvent>

function measure(positions: Positions, previous: Positions) {
  const points = Array.from(positions, ([pointerId, { clientX, clientY }]) => {
    const last = previous.get(pointerId) ?? { clientX, clientY }

    return Object.freeze({
      pointerId,
      clientX,
      clientY,
      deltaX: clientX - last.clientX,
      deltaY: clientY - last.clientY
    })
  })
  const [a, b] = points
  const dx = b ? b.clientX - a.clientX : 0
  const dy = b ? b.clientY - a.clientY : 0

  return {
    points: Object.freeze(points),
    x: points.reduce((sum, p) => sum + p.clientX, 0) / points.length,
    y: points.reduce((sum, p) => sum + p.clientY, 0) / points.length,
    distance: Math.hypot(dx, dy),
    angle: Math.atan2(dy, dx)
  }
}

type Geometry = ReturnType<typeof measure>

export interface GestureOptions {
  /** Motion threshold in client CSS pixels. */
  threshold?: number
  longPressMs?: number
  swipeDistance?: number
  swipeMs?: number
  /** Quiet interval between pixel wheel swipes. */
  wheelIdleMs?: number
  /** Contact sources owned by the watched surface. Mouse uses native events by default. */
  pointerDevices?: readonly ('touch' | 'pen' | 'mouse')[]
  /** Pointer contacts required for a swipe. */
  swipeContacts?: number
  /** Modifiers permitted on the scroll stream. Default leaves modified wheel events alone. */
  wheelSwipeModifiers?: readonly ModifierKey[]
  /** Route pixel scroll to swipes on this surface. */
  wheelSwipe?: 'off' | 'normal' | 'reverse'
  /** Capture all wheel events by default. Embedded surfaces may release unused scroll. */
  wheelDefault?: 'capture' | 'handled'
}

export function gestureOptions(options: GestureOptions) {
  const values = {
    threshold: options.threshold ?? CLICK_THRESHOLD,
    longPressMs: options.longPressMs ?? 500,
    swipeDistance: options.swipeDistance ?? 48,
    swipeMs: options.swipeMs ?? 350,
    wheelIdleMs: options.wheelIdleMs ?? 200
  }

  if (
    Object.values(values).some((value) => !Number.isFinite(value) || value <= 0)
  ) {
    throw new RangeError('Gesture thresholds must be finite and positive')
  }

  const pointerDevices = options.pointerDevices ?? (['touch', 'pen'] as const)
  const wheelSwipeModifiers = options.wheelSwipeModifiers ?? []
  const swipeContacts = options.swipeContacts ?? 1
  const wheelSwipe = options.wheelSwipe ?? 'off'
  const wheelDefault = options.wheelDefault ?? 'capture'

  if (
    !Array.isArray(pointerDevices) ||
    pointerDevices.some(
      (device) => !['touch', 'pen', 'mouse'].includes(device)
    ) ||
    !Array.isArray(wheelSwipeModifiers) ||
    wheelSwipeModifiers.some((key) => !ModifierKeyList.includes(key)) ||
    !Number.isInteger(swipeContacts) ||
    swipeContacts < 1 ||
    swipeContacts > 5 ||
    !['off', 'normal', 'reverse'].includes(wheelSwipe) ||
    !['capture', 'handled'].includes(wheelDefault)
  ) {
    throw new RangeError('Invalid gesture source settings')
  }

  return {
    ...values,
    swipeContacts,
    wheelSwipe,
    wheelDefault,
    pointerDevices: [...pointerDevices],
    wheelSwipeModifiers: [...wheelSwipeModifiers]
  }
}

export interface GestureSample {
  x: number
  y: number
  keys: GestureKey[]
  gesture: GestureInput
  dx: number
  dy: number
  event?: PointerEvent | WheelEvent
  source: InputSource
  signal?: AbortSignal
}

const { TAP, LONG_PRESS, DRAG, PAN, PINCH, ROTATE } = GestureKey
const transforms = [DRAG, PAN, PINCH, ROTATE] as const

type Transform = (typeof transforms)[number]
const starts = {
  [DRAG]: GestureKey.DRAG_START,
  [PAN]: GestureKey.PAN_START,
  [PINCH]: GestureKey.PINCH_START,
  [ROTATE]: GestureKey.ROTATE_START
}
const ends = {
  [DRAG]: GestureKey.DRAG_END,
  [PAN]: GestureKey.PAN_END,
  [PINCH]: GestureKey.PINCH_END,
  [ROTATE]: GestureKey.ROTATE_END
}

/** Measurements for a fixed set of pointers. No access to bindings or callback results. */
export class GestureState {
  private readonly started: number

  private readonly first: Geometry

  private previous: Geometry

  private positions: Positions

  private readonly controller = new AbortController()

  private readonly timer?: ReturnType<typeof setTimeout>

  private readonly active = new Set<Transform>()

  private held = false

  private moved = false

  constructor(
    private readonly origins: Positions,
    private readonly press: PointerEvent,
    private readonly options: Required<GestureOptions>,
    private readonly update: (sample: GestureSample) => void
  ) {
    this.started = press.timeStamp
    this.positions = new Map(origins)
    this.first = this.previous = measure(origins, origins)
    if (this.size === 1) {
      this.timer = setTimeout(() => {
        this.held = true
        this.publish([LONG_PRESS], 'trigger', press, this.first)
      }, options.longPressMs)
    }
  }

  includes(pointerId: number) {
    return this.origins.has(pointerId)
  }

  get size() {
    return this.origins.size
  }

  get pending() {
    return !this.moved && !this.held
  }

  private publish(
    keys: GestureKey[],
    phase: GestureInput['phase'],
    event: PointerEvent,
    at: Geometry,
    motion: Partial<
      Pick<GestureSample, 'dx' | 'dy'> &
        Pick<GestureInput, 'scale' | 'rotation' | 'direction'>
    > = {}
  ) {
    const { signal } = this.controller

    if (!keys.length || signal.aborted) {
      return
    }

    const { dx = 0, dy = 0, scale = 1, rotation = 0, direction } = motion
    const elapsed =
      phase === 'start' ? 0 : Math.max(0, event.timeStamp - this.started)
    const durationMs =
      keys[0] === LONG_PRESS ? this.options.longPressMs : elapsed

    this.update({
      keys,
      gesture: {
        phase,
        device: this.press.pointerType as GestureInput['device'],
        contacts: at.points.length,
        points: at.points,
        durationMs,
        scale,
        rotation,
        direction
      },
      x: at.x,
      y: at.y,
      dx,
      dy,
      event,
      source: {
        kind: 'pointer',
        event: phase === 'start' ? this.press : event
      },
      signal
    })
  }

  move(event: PointerEvent) {
    const { pointerId, clientX, clientY } = event
    const origin = this.origins.get(pointerId)
    const last = this.positions.get(pointerId)

    if (
      !origin ||
      !last ||
      (clientX === last.clientX && clientY === last.clientY)
    ) {
      return
    }

    const prior = this.moved ? this.positions : this.origins
    const positions = new Map(this.positions).set(pointerId, event)

    this.positions = positions

    if (
      !this.moved &&
      Math.hypot(clientX - origin.clientX, clientY - origin.clientY) <
        this.options.threshold
    ) {
      return
    }

    clearTimeout(this.timer)
    this.moved = true
    const now = measure(positions, prior)
    const before = this.previous

    this.previous = now
    const dx = now.x - before.x
    const dy = now.y - before.y
    const separated =
      positions.size === 2 && now.distance > 0 && before.distance > 0
    const scale = separated ? now.distance / before.distance : 1
    const angle = now.angle - before.angle
    const rotation = separated
      ? Math.atan2(Math.sin(angle), Math.cos(angle))
      : 0
    const changed: Transform[] = []

    if (dx || dy) {
      if (this.size === 1) {
        changed.push(DRAG)
      }

      if (this.size === 2) {
        changed.push(PAN)
      }
    }

    if (scale !== 1) {
      changed.push(PINCH)
    }

    if (rotation) {
      changed.push(ROTATE)
    }

    const started = changed.filter((key) => !this.active.has(key))

    for (const key of started) {
      this.active.add(key)
    }

    this.publish(
      started.map((key) => starts[key]),
      'start',
      event,
      this.first
    )
    this.publish(changed, 'update', event, now, { dx, dy, scale, rotation })
  }

  end(event: PointerEvent, firstLift: boolean) {
    clearTimeout(this.timer)
    this.move(event)
    const at = measure(this.positions, this.positions)

    this.publish(
      transforms.filter((key) => this.active.has(key)).map((key) => ends[key]),
      'end',
      event,
      at
    )

    if (!firstLift || this.held) {
      return
    }

    if (!this.moved) {
      if (this.size === 1) {
        this.publish([TAP], 'trigger', event, this.first)
      }

      return
    }

    if (this.size !== this.options.swipeContacts) {
      return
    }

    const dx = at.x - this.first.x
    const dy = at.y - this.first.y
    const direction = swipeDirection(
      {
        deltaX: dx,
        deltaY: dy,
        durationMs: event.timeStamp - this.started
      },
      this.options
    )

    if (direction) {
      this.publish(
        [swipeKeys[direction]],
        'trigger',
        event,
        measure(this.positions, this.origins),
        { dx, dy, direction }
      )
    }
  }

  cancel() {
    clearTimeout(this.timer)
    this.controller.abort()
  }
}
