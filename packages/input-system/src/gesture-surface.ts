import type { GestureQuery } from './gesture-rules.js'
import type { ModifierKeys } from '@asyra/utils'
import {
  GestureState,
  type GestureOptions,
  type GestureSample
} from './gesture-recognizer.js'
import { eventModifiers } from './input-scope.js'

const controls =
  'button,select,input,textarea,a[href],[role="button"],[role="textbox"],[contenteditable]:not([contenteditable="false"])'

/** Browser ownership exists only while this instance has gesture bindings. */
export class GestureSurface {
  private target?: HTMLElement

  private restore?: () => void

  private readonly contacts = new Map<
    GestureQuery['device'],
    {
      positions: Map<number, PointerEvent>
      groups: Set<GestureState>
      lifted: boolean
    }
  >()

  constructor(
    private readonly enabled: (
      query: GestureQuery,
      modifiers?: ModifierKeys
    ) => boolean,
    private readonly update: (
      sample: GestureSample,
      modifiers: ModifierKeys
    ) => void
  ) {}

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
    this.cancel()
    this.target = undefined
    this.sync()
  }

  sync() {
    const target = this.target

    for (const device of this.contacts.keys()) {
      if (!this.enabled({ device })) {
        this.releaseDevice(device)
      }
    }

    if (!target || !this.enabled({ device: 'touch' })) {
      this.restore?.()
      this.restore = undefined

      return
    }

    if (this.restore) {
      return
    }

    const previous = target.style.touchAction

    target.style.touchAction = 'none'
    this.restore = () => {
      if (target.style.touchAction === 'none') {
        target.style.touchAction = previous
      }
    }
  }

  get trackingMouse() {
    return this.contacts.has('mouse')
  }

  private releaseDevice(device: GestureQuery['device']) {
    const contact = this.contacts.get(device)

    if (!contact) {
      return
    }

    this.contacts.delete(device)
    for (const group of contact.groups) {
      group.cancel()
    }

    for (const id of contact.positions.keys()) {
      this.release(id)
    }
  }

  cancel() {
    for (const device of this.contacts.keys()) {
      this.releaseDevice(device)
    }
  }

  acceptsWheel(event: WheelEvent) {
    const source = event.composedPath()[0] as Element

    return !!this.target && !source?.closest?.(controls)
  }

  private release(id: number) {
    if (this.target?.hasPointerCapture?.(id)) {
      this.target.releasePointerCapture(id)
    }
  }

  private begin(
    event: PointerEvent,
    target: HTMLElement,
    options: Required<GestureOptions>
  ) {
    const device = event.pointerType
    const source = event.composedPath()[0] as Element

    if (
      event.defaultPrevented ||
      source?.closest?.(controls) ||
      (device !== 'touch' && device !== 'pen' && device !== 'mouse')
    ) {
      return
    }

    const current = this.contacts.get(device)

    if (event.button !== 0 || (!current && !event.isPrimary)) {
      return
    }

    const modifiers = eventModifiers(event)

    // Only the initial press needs to claim the browser stream.
    if (!current && !this.enabled({ device }, modifiers)) {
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
    const contact = current ?? {
      positions: new Map<number, PointerEvent>(),
      groups: new Set<GestureState>(),
      lifted: false
    }

    this.contacts.set(device, contact)
    contact.positions.set(event.pointerId, event)

    // A pending press becomes part of the larger group. An established group
    // retains its own origin and receives only its participants' samples.
    for (const group of contact.groups) {
      if (group.pending) {
        group.cancel()
        contact.groups.delete(group)
      }
    }

    const group = new GestureState(
      new Map(contact.positions),
      event,
      options,
      (sample) => this.update(sample, modifiers)
    )

    contact.groups.add(group)
  }

  route(event: PointerEvent, options: Required<GestureOptions>) {
    const target = this.target

    if (!target || event.currentTarget !== target) {
      return
    }

    if (event.type === 'pointerdown') {
      this.begin(event, target, options)

      return
    }

    const { pointerId, type } = event
    const pointerType = event.pointerType as GestureQuery['device']
    const contact = this.contacts.get(pointerType)

    if (!contact?.positions.has(pointerId)) {
      return
    }

    const { positions, groups } = contact

    positions.set(pointerId, event)
    try {
      for (const group of [...groups]) {
        if (!group.includes(pointerId)) {
          continue
        }

        if (type === 'pointermove') {
          group.move(event)
        } else {
          if (type === 'pointerup') {
            group.end(event, !contact.lifted && positions.size === group.size)
          } else {
            group.cancel()
          }

          groups.delete(group)
        }
      }
    } catch (error) {
      this.releaseDevice(pointerType)
      throw error
    } finally {
      if (type !== 'pointermove') {
        contact.lifted = true
        positions.delete(pointerId)
        if (!positions.size && contact === this.contacts.get(pointerType)) {
          this.contacts.delete(pointerType)
        }

        this.release(pointerId)
      }
    }
  }
}
