/** One primary contact per input instance. Native mouse events retain click counts. */
export class DirectPointer {
  private contact?: {
    id: number
    controller: AbortController
    surface?: HTMLElement
  }

  private enabled = false

  private surface?: HTMLElement

  private restoreTouchAction?: () => void

  get active() {
    return this.contact !== undefined
  }

  attach(target: Window | HTMLElement) {
    if (
      'style' in target &&
      target !== target.ownerDocument?.body &&
      target !== target.ownerDocument?.documentElement
    ) {
      this.surface = target
      this.setEnabled(this.enabled)
    }
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled
    const surface = this.surface

    if (!enabled) {
      this.restoreTouchAction?.()
      this.restoreTouchAction = undefined
    } else if (surface && !this.restoreTouchAction) {
      // Browsers choose between native panning and a drag before pointerdown.
      const previous = surface.style.touchAction

      surface.style.touchAction = 'none'
      this.restoreTouchAction = () => {
        if (surface.style.touchAction === 'none') {
          surface.style.touchAction = previous
        }
      }
    }
  }

  detach() {
    this.restoreTouchAction?.()
    this.restoreTouchAction = undefined
    this.surface = undefined
  }

  owns(event: PointerEvent) {
    return this.contact !== undefined && this.contact.id === event.pointerId
  }

  begin(event: PointerEvent) {
    if (
      !this.enabled ||
      !event.isPrimary ||
      event.button !== 0 ||
      event.defaultPrevented ||
      this.active ||
      (event.pointerType !== 'touch' && event.pointerType !== 'pen')
    ) {
      return
    }

    // Leave nested controls and their implicit capture with their original owner.
    const surface = event.target === this.surface ? this.surface : undefined

    if (
      !this.surface &&
      (event.target as Element)?.closest?.(
        'button,select,a[href],[role="button"],[role="textbox"]'
      )
    ) {
      return
    }

    const controller = new AbortController()

    this.contact = { id: event.pointerId, controller, surface }
    event.preventDefault()
    if (surface?.isConnected) {
      try {
        surface.setPointerCapture?.(event.pointerId)
      } catch (error) {
        // A pointer may have already left the document before dispatch.
        this.contact = undefined
        if ((error as Error).name === 'NotFoundError') {
          return
        }

        throw error
      }

      if (surface.hasAttribute('tabindex')) {
        surface.focus({ preventScroll: true })
      }
    }

    return controller.signal
  }

  finish(cancelled: boolean) {
    const contact = this.contact

    if (!contact) {
      return
    }

    this.contact = undefined
    const { surface, id, controller } = contact

    if (cancelled) {
      controller.abort()
      if (surface?.hasPointerCapture?.(id)) {
        surface.releasePointerCapture(id)
      }
    }
  }
}
