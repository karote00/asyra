import { GestureKey, type GestureInput, type InputSource } from '@asyra/utils'
import { swipeDirection } from './motion-source.js'
import { CLICK_THRESHOLD } from './constants.js'

interface Point {
  x: number
  y: number
}

interface Geometry extends Point {
  distance: number
  angle: number
}

function measure(points: Map<number, Point>): Geometry {
  const [a, b] = points.values()
  let x = 0
  let y = 0

  for (const point of points.values()) {
    x += point.x
    y += point.y
  }

  return {
    x: x / points.size,
    y: y / points.size,
    distance: b ? Math.hypot(b.x - a.x, b.y - a.y) : 0,
    angle: b ? Math.atan2(b.y - a.y, b.x - a.x) : 0
  }
}

export interface GestureOptions {
  /** Motion threshold in client CSS pixels. */
  threshold?: number
  longPressMs?: number
  swipeDistance?: number
  swipeMs?: number
  /** Quiet interval between pixel wheel swipes. */
  wheelIdleMs?: number
  /** Touch contacts used by an unfiltered swipe binding. */
  swipeContacts?: number
  /** Route pixel scroll to unfiltered swipes on this surface. */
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

  const swipeContacts = options.swipeContacts ?? 1
  const wheelSwipe = options.wheelSwipe ?? 'off'
  const wheelDefault = options.wheelDefault ?? 'capture'

  if (
    !Number.isInteger(swipeContacts) ||
    swipeContacts < 1 ||
    swipeContacts > 5 ||
    !['off', 'normal', 'reverse'].includes(wheelSwipe) ||
    !['capture', 'handled'].includes(wheelDefault)
  ) {
    throw new RangeError('Invalid gesture source settings')
  }

  return { ...values, swipeContacts, wheelSwipe, wheelDefault }
}

export interface GestureSample extends Point {
  gesture: GestureInput
  dx: number
  dy: number
  event?: PointerEvent | WheelEvent
  source: InputSource
  signal: AbortSignal
}

const { TAP, LONG_PRESS, SWIPE, DRAG, PAN, PINCH, ROTATE } = GestureKey

/** Each change in contact count starts a fresh candidate before recognition. */
export class GestureRecognizer {
  readonly points = new Map<number, Point>()

  private origins = new Map<number, Point>()

  private first!: Geometry

  private previous!: Geometry

  private started = 0

  private press!: PointerEvent

  private timer?: ReturnType<typeof setTimeout>

  private active = new Set<GestureKey>()

  private controller = new AbortController()

  private moved = false

  private finished = false

  constructor(
    readonly device: GestureInput['device'],
    private readonly options: Required<GestureOptions>,
    private readonly wants: (key: GestureKey, count: number) => boolean,
    private readonly emit: (sample: GestureSample) => void
  ) {}

  add(event: PointerEvent) {
    this.points.set(event.pointerId, { x: event.clientX, y: event.clientY })
    clearTimeout(this.timer)
    // Never turn an accepted drag into navigation or resume it on the last finger.
    if (this.finished || this.active.size || this.points.size > 5) {
      this.cancel()

      return
    }

    this.moved = false
    this.origins = new Map(this.points)
    this.first = this.previous = measure(this.points)
    this.started = event.timeStamp
    this.press = event
    if (this.wants(LONG_PRESS, this.points.size)) {
      this.timer = setTimeout(() => {
        this.finished = true
        this.send(LONG_PRESS, 'trigger', event, this.previous)
      }, this.options.longPressMs)
    }
  }

  private send(
    key: GestureKey,
    phase: GestureInput['phase'],
    event: PointerEvent,
    at: Geometry,
    dx = 0,
    dy = 0,
    scale = 1,
    rotation = 0,
    direction?: GestureInput['direction']
  ) {
    if (this.controller.signal.aborted) {
      return
    }

    this.emit({
      gesture: {
        key,
        phase,
        device: this.device,
        contacts: this.points.size,
        scale,
        rotation,
        direction
      },
      x: at.x,
      y: at.y,
      dx,
      dy,
      event,
      // A drag starts at the press even when a later movement admits it.
      source: {
        kind: 'pointer',
        event: phase === 'start' ? this.press : event
      },
      signal: this.controller.signal
    })
  }

  move(event: PointerEvent) {
    if (this.finished) {
      return
    }

    const x = event.clientX
    const y = event.clientY
    const origin = this.origins.get(event.pointerId)

    if (!origin) {
      return
    }

    this.points.set(event.pointerId, { x, y })
    if (
      !this.moved &&
      Math.hypot(x - origin.x, y - origin.y) < this.options.threshold
    ) {
      return
    }

    this.moved = true
    clearTimeout(this.timer)
    const count = this.points.size
    const now = measure(this.points)
    const last = this.previous
    const dx = now.x - last.x
    const dy = now.y - last.y
    const separated = count === 2 && now.distance > 0 && last.distance > 0
    const scale = separated ? now.distance / last.distance : 1
    const angle = now.angle - last.angle
    const rotation = separated
      ? Math.atan2(Math.sin(angle), Math.cos(angle))
      : 0

    this.previous = now
    for (const key of [DRAG, PAN, PINCH, ROTATE]) {
      if (!this.wants(key, count)) {
        continue
      }

      const translated = dx !== 0 || dy !== 0
      const changed =
        (key === PINCH && scale !== 1) ||
        (key === ROTATE && rotation !== 0) ||
        ((key === PAN || key === DRAG) && translated)

      if (!changed) {
        continue
      }

      if (!this.active.has(key)) {
        this.active.add(key)
        this.send(key, 'start', event, this.first)
      }

      this.send(key, 'update', event, now, dx, dy, scale, rotation)
    }
  }

  end(event: PointerEvent) {
    clearTimeout(this.timer)
    if (this.finished) {
      return
    }

    this.move(event)
    this.finished = true
    const at = this.previous
    const count = this.points.size

    if (this.active.size) {
      for (const key of this.active) {
        this.send(key, 'end', event, at)
      }
    } else if (!this.moved && this.wants(TAP, count)) {
      this.send(TAP, 'trigger', event, at)
    } else if (this.moved && this.wants(SWIPE, count)) {
      const dx = at.x - this.first.x
      const dy = at.y - this.first.y
      const direction = swipeDirection(
        { deltaX: dx, deltaY: dy, durationMs: event.timeStamp - this.started },
        this.options
      )

      if (direction) {
        this.send(SWIPE, 'trigger', event, at, dx, dy, 1, 0, direction)
      }
    }
  }

  cancel() {
    clearTimeout(this.timer)
    this.finished = true
    this.controller.abort()
  }
}
