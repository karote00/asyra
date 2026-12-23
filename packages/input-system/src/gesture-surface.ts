import { type RawInputEvent, InputType, MouseButton } from '@asyra/utils'
import { inputOwner } from './input-scope.js'
import {
  GestureRecognizer,
  gestureOptions,
  type GestureOptions,
  type GestureSample
} from './gesture-recognizer.js'
import { gestureMatches, type GestureBindings } from './gesture-rules.js'
import type { InputSystem } from './input-system.js'
import type { InputEventCombo } from './event-mappings.js'

const controls =
  'button,select,input,textarea,a[href],[role="button"],[role="textbox"],[contenteditable]:not([contenteditable="false"])'

interface PrimaryPointer {
  down(event: PointerEvent, signal: AbortSignal): void
  move(event: PointerEvent): void
  up(event: PointerEvent): void
  cancel(): void
}

/** One listener set owns primary pointer mappings and explicit gestures. */
export class GestureSurface {
  private target?: HTMLElement | Window

  private primary = false

  private contact?: { id: number; controller: AbortController }

  private bindings: GestureBindings = []

  private restore?: () => void

  private active?: GestureRecognizer

  private thresholds = gestureOptions({})

  constructor(
    private readonly owner: InputSystem,
    private readonly blocked: () => boolean,
    private readonly admit: (
      eventName: string,
      combo: InputEventCombo,
      raw: RawInputEvent
    ) => boolean,
    private readonly pointer: PrimaryPointer
  ) {}

  configure(options: GestureOptions) {
    const next = gestureOptions(options)

    this.cancelGesture()
    this.thresholds = next
  }

  register(bindings: GestureBindings) {
    this.cancelGesture()
    this.bindings = bindings
    this.sync()
  }

  setPrimary(enabled: boolean) {
    this.primary = enabled
    if (!enabled) {
      this.cancelContact()
    }

    this.sync()
  }

  attach(target: Window | HTMLElement) {
    this.target = target
    this.sync()
  }

  private get surface() {
    const target = this.target

    if (
      target &&
      'style' in target &&
      target !== target.ownerDocument?.body &&
      target !== target.ownerDocument?.documentElement
    ) {
      return target
    }
  }

  detach() {
    this.cancel()
    this.target = undefined
    this.sync()
  }

  private sync() {
    const target = this.target

    this.restore?.()
    this.restore = undefined
    const surface = this.surface

    if (!target || (!this.primary && (!surface || !this.bindings.length))) {
      return
    }

    const previous = surface?.style.touchAction
    const touch =
      this.primary ||
      this.bindings.some(
        ({ combo }) =>
          !combo.gesture?.device || combo.gesture.device !== 'mouse'
      )
    const doc =
      'ownerDocument' in target ? target.ownerDocument : target.document
    const host = doc.defaultView
    const events = [
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'lostpointercapture'
    ] as const

    if (touch && surface) {
      surface.style.touchAction = 'none'
    }

    for (const event of events) {
      target.addEventListener(event, this.route as EventListener)
    }

    host?.addEventListener('blur', this.cancel)
    doc.addEventListener('visibilitychange', this.hidden)
    this.restore = () => {
      if (touch && surface?.style.touchAction === 'none') {
        surface.style.touchAction = previous ?? ''
      }

      for (const event of events) {
        target.removeEventListener(event, this.route as EventListener)
      }

      host?.removeEventListener('blur', this.cancel)
      doc.removeEventListener('visibilitychange', this.hidden)
    }
  }

  get tracking() {
    return !!this.active || !!this.contact
  }

  private hidden = (event: Event) => {
    if ((event.currentTarget as Document).hidden) {
      this.cancel()
    }
  }

  cancel = () => {
    this.cancelContact()
    this.cancelGesture()
  }

  private cancelContact() {
    const contact = this.contact

    if (contact) {
      this.contact = undefined
      this.pointer.cancel()
      contact.controller.abort()
      this.release(contact.id)
    }
  }

  private cancelGesture() {
    const session = this.active

    this.active = undefined
    session?.cancel()
    if (session) {
      for (const id of session.points.keys()) {
        this.release(id)
      }
    }
  }

  private release(id: number) {
    const surface = this.surface

    if (surface?.hasPointerCapture?.(id)) {
      surface.releasePointerCapture(id)
    }
  }

  private begin(event: PointerEvent) {
    const target = this.surface
    const device = event.pointerType
    const owner = inputOwner(event)
    const source = event.composedPath()[0] as Element

    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      (owner && owner !== this.owner) ||
      source?.closest?.(controls) ||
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
    const relevant = target
      ? this.bindings.filter(
          ({ combo }) =>
            (combo.gesture?.device
              ? combo.gesture.device === device
              : device !== 'mouse') &&
            !combo.modifiers?.some((key) => !modifiers[key])
        )
      : []
    const direct = !relevant.length && !this.active

    if (direct && (!this.primary || device === 'mouse')) {
      return
    }

    if (
      target?.isConnected &&
      (event.target === target || device === 'mouse')
    ) {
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
    if (direct) {
      const controller = new AbortController()

      this.contact = { id: event.pointerId, controller }
      if (
        target &&
        event.target === target &&
        target.hasAttribute('tabindex')
      ) {
        target.focus({ preventScroll: true })
      }

      if (!controller.signal.aborted) {
        this.pointer.down(event, controller.signal)
      }

      return
    }

    this.active ??= new GestureRecognizer(
      device,
      this.thresholds,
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

    if (!target || event.currentTarget !== target) {
      return
    }

    if (this.contact) {
      if (event.pointerId !== this.contact.id) {
        return
      }

      if (event.type === 'pointermove') {
        this.pointer.move(event)
      } else if (event.type === 'pointerup') {
        this.contact = undefined
        this.pointer.up(event)
      } else if (event.type !== 'pointerdown') {
        this.cancelContact()
      }

      return
    }

    if (this.blocked()) {
      return
    }

    if (event.type === 'pointerdown') {
      this.begin(event)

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
      shift: event.shiftKey,
      ctrl: event.ctrlKey,
      alt: event.altKey,
      meta: event.metaKey
    }

    for (const { name, combo } of bindings) {
      if (signal.aborted || !gestureMatches(combo, gesture)) {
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
          button: MouseButton.LEFT,
          signal
        },
        ...(combo.detail && { detail: { ...combo.detail } })
      }

      if (this.admit(name, combo, raw) && combo.gesture?.exclusive) {
        break
      }
    }
  }
}
