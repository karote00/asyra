import { motionSample, type MotionSource } from './motion-source.js'
import { WheelSwipe } from './wheel-swipe.js'
import {
  type ModifierKey,
  type RawInputEvent,
  InputType,
  MouseButton
} from '@asyra/utils'
import { inputOwner } from './input-scope.js'
import {
  GestureRecognizer,
  gestureOptions,
  type GestureOptions,
  type GestureSample
} from './gesture-recognizer.js'
import {
  gestureMatches,
  isSemanticSwipe,
  type GestureBindings
} from './gesture-rules.js'
import type { InputSystem } from './input-system.js'
import type { InputEventCombo } from './event-mappings.js'

const pointerEvents = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'lostpointercapture'
] as const

const controls =
  'button,select,input,textarea,a[href],[role="button"],[role="textbox"],[contenteditable]:not([contenteditable="false"])'

/** Browser ownership exists only while this instance has gesture bindings. */
export class GestureSurface {
  private target?: HTMLElement

  private registered: GestureBindings = []

  private bindings: GestureBindings = []

  private motionBindings: GestureBindings = []

  private readonly sources = new Set<AbortController>()

  private readonly wheel = new WheelSwipe()

  private wheelBindings: GestureBindings = []

  private restore?: () => void

  private active?: GestureRecognizer

  private options = gestureOptions({})

  constructor(
    private readonly owner: InputSystem,
    private readonly blocked: () => boolean,
    private readonly admit: (
      eventName: string,
      combo: InputEventCombo,
      raw: RawInputEvent,
      source: GestureSample['source']
    ) => boolean
  ) {}

  configure(options: GestureOptions) {
    const next = gestureOptions(options)

    this.options = next
    this.register(this.registered)
  }

  register(bindings: GestureBindings) {
    this.cancel()
    this.registered = bindings
    this.motionBindings = []
    this.bindings = []
    this.wheelBindings = []
    for (const binding of bindings) {
      if (binding.combo.gesture?.device === 'wheel') {
        this.wheelBindings.push(binding)
      } else if (isSemanticSwipe(binding)) {
        this.bindings.push({ ...binding, contacts: this.options.swipeContacts })
        if (!binding.combo.modifiers?.length) {
          this.motionBindings.push(binding)
        }

        if (this.options.wheelSwipe !== 'off') {
          this.wheelBindings.push(binding)
        }
      } else {
        this.bindings.push(binding)
      }
    }

    this.sync()
  }

  attach(target: Window | HTMLElement) {
    if (
      'style' in target &&
      target !== target.ownerDocument?.body &&
      target !== target.ownerDocument?.documentElement
    ) {
      this.target = target
      this.sync()
    }
  }

  detach() {
    this.disconnectSources()
    this.cancel()
    this.target = undefined
    this.sync()
  }

  private sync() {
    const target = this.target

    this.restore?.()
    this.restore = undefined
    if (!target || (!this.bindings.length && !this.wheelBindings.length)) {
      return
    }

    const previous = target.style.touchAction
    const touch = this.bindings.some(
      ({ combo }) => !combo.gesture?.device || combo.gesture.device !== 'mouse'
    )
    const host = target.ownerDocument.defaultView
    const events = this.bindings.length ? pointerEvents : []

    if (touch) {
      target.style.touchAction = 'none'
    }

    for (const event of events) {
      target.addEventListener(event, this.route)
    }

    host?.addEventListener('blur', this.cancel)
    target.ownerDocument.addEventListener('visibilitychange', this.hidden)
    this.restore = () => {
      if (touch && target.style.touchAction === 'none') {
        target.style.touchAction = previous
      }

      for (const event of events) {
        target.removeEventListener(event, this.route)
      }

      host?.removeEventListener('blur', this.cancel)
      target.ownerDocument.removeEventListener('visibilitychange', this.hidden)
    }
  }

  get tracking() {
    return !!this.active
  }

  private hidden = () => {
    if (this.target?.ownerDocument.hidden) {
      this.cancel()
    }
  }

  cancel = () => {
    this.wheel.cancel()
    const session = this.active

    this.active = undefined
    session?.cancel()
    if (session) {
      for (const id of session.points.keys()) {
        this.release(id)
      }
    }
  }

  get captureWheel() {
    return this.options.wheelDefault === 'capture'
  }

  connect(source: MotionSource) {
    const controller = new AbortController()
    const { signal } = controller

    const disconnect = () => {
      this.sources.delete(controller)
      controller.abort()
    }

    this.sources.add(controller)
    try {
      source((motion) => {
        if (
          signal.aborted ||
          this.active ||
          this.blocked() ||
          this.target?.ownerDocument.hidden ||
          !this.motionBindings.length
        ) {
          return false
        }

        const sample = motionSample(motion, this.options, signal)

        return sample ? this.dispatch(sample, this.motionBindings) : false
      }, signal)
    } catch (error) {
      disconnect()
      throw error
    }

    return disconnect
  }

  disconnectSources() {
    const sources = [...this.sources]

    this.sources.clear()
    for (const source of sources) {
      source.abort()
    }
  }

  handleWheel(event: WheelEvent, modifiers: ModifierKey[]) {
    if (!this.wheelBindings.length || !this.target) {
      return false
    }

    const source = event.composedPath()[0] as Element

    if (this.active || this.blocked() || source?.closest?.(controls)) {
      this.wheel.cancel()

      return false
    }

    return this.wheel.consume(
      event,
      modifiers,
      this.wheelBindings,
      this.options,
      (sample, bindings) => this.dispatch(sample, bindings)
    )
  }

  private release(id: number) {
    if (this.target?.hasPointerCapture?.(id)) {
      this.target.releasePointerCapture(id)
    }
  }

  private begin(event: PointerEvent, target: HTMLElement) {
    const device = event.pointerType
    const owner = inputOwner(event)
    const source = event.composedPath()[0] as Element

    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      (owner && owner !== this.owner) ||
      source.closest?.(controls) ||
      (device !== 'touch' && device !== 'pen' && device !== 'mouse') ||
      (this.active && this.active.device !== device) ||
      (!this.active && !event.isPrimary)
    ) {
      return
    }

    const modifiers = {
      shift: event.shiftKey,
      ctrl: event.ctrlKey,
      alt: event.altKey,
      meta: event.metaKey
    }
    const relevant = this.bindings.filter(
      ({ combo }) =>
        (combo.gesture?.device
          ? combo.gesture.device === device
          : device !== 'mouse') &&
        !combo.modifiers?.some((key) => !modifiers[key])
    )

    if (!relevant.length && !this.active) {
      return
    }

    if (target.isConnected && (event.target === target || device === 'mouse')) {
      try {
        target.setPointerCapture?.(event.pointerId)
      } catch (error) {
        if ((error as Error).name === 'NotFoundError') {
          return
        }

        throw error
      }
    }

    event.preventDefault()
    this.wheel.cancel()
    this.active ??= new GestureRecognizer(
      device,
      this.options,
      (key, count) =>
        relevant.some(
          (binding) =>
            binding.contacts === count && binding.combo.keys[0] === key
        ),
      (sample) => this.dispatch(sample, relevant)
    )
    this.active.add(event)
  }

  private route = (event: PointerEvent) => {
    const target = this.target
    const session = this.active

    if (!target || this.blocked() || event.currentTarget !== target) {
      return
    }

    if (event.type === 'pointerdown') {
      this.begin(event, target)

      return
    }

    if (
      !session?.points.has(event.pointerId) ||
      session.device !== event.pointerType
    ) {
      return
    }

    if (event.type === 'pointercancel' || event.type === 'lostpointercapture') {
      this.cancel()

      return
    }

    if (event.type === 'pointermove') {
      try {
        session.move(event)
      } catch (error) {
        this.cancel()
        throw error
      }
    } else {
      try {
        session.end(event)
      } catch (error) {
        this.cancel()
        throw error
      } finally {
        session.points.delete(event.pointerId)
        if (!session.points.size && session === this.active) {
          this.active = undefined
        }

        this.release(event.pointerId)
      }
    }
  }

  private dispatch(sample: GestureSample, bindings: GestureBindings) {
    const { gesture, event, signal } = sample
    const modifiers = {
      shift: event?.shiftKey ?? false,
      ctrl: event?.ctrlKey ?? false,
      alt: event?.altKey ?? false,
      meta: event?.metaKey ?? false
    }

    // A callback can unregister or replace the remaining alternatives.
    const current = this.registered
    let accepted = false

    for (const binding of bindings) {
      if (signal.aborted || current !== this.registered) {
        break
      }

      const { name, combo } = binding

      if (
        (gesture.contacts > 0 && binding.contacts !== gesture.contacts) ||
        !gestureMatches(combo, gesture)
      ) {
        continue
      }

      const raw: RawInputEvent = {
        type: InputType.GESTURE,
        keys: [gesture.key],
        gesture: { ...gesture },
        modifiers: { ...modifiers },
        pointer: {
          clientX: sample.x,
          clientY: sample.y,
          deltaX: sample.dx,
          deltaY: sample.dy,
          deltaZ: 0,
          button: gesture.contacts ? MouseButton.LEFT : MouseButton.NONE,
          signal
        },
        ...(combo.detail && { detail: { ...combo.detail } })
      }

      if (this.admit(name, combo, raw, sample.source)) {
        accepted = true
        if (combo.gesture?.exclusive) {
          break
        }
      }
    }

    return accepted
  }
}
