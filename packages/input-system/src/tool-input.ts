interface ToolInput {
  active(): boolean
  dispatch(event: PointerEvent, x: number, y: number): void
  cancel(): void
}

/** Claim only primary gestures beginning on the supplied editor surface. */
export function bindToolInput(
  host: HTMLElement,
  surface: HTMLElement,
  signal: AbortSignal,
  owner: ToolInput
) {
  let pointer: number | undefined

  function cancel() {
    if (pointer === undefined) {
      return
    }

    const id = pointer

    pointer = undefined
    if (surface.hasPointerCapture(id)) {
      surface.releasePointerCapture(id)
    }

    owner.cancel()
  }

  function route(event: PointerEvent) {
    if (!event.isPrimary) {
      return
    }

    if (event.type === 'pointerdown') {
      if (
        !owner.active() ||
        event.button !== 0 ||
        !event.composedPath().includes(surface)
      ) {
        return
      }

      pointer = event.pointerId
      surface.focus({ preventScroll: true })
      surface.setPointerCapture(pointer)
    } else if (event.pointerId !== pointer) {
      return
    }

    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.type === 'pointercancel' || event.type === 'lostpointercapture') {
      cancel()

      return
    }

    const rect = surface.getBoundingClientRect()

    if (event.type === 'pointerup') {
      pointer = undefined
    }

    try {
      owner.dispatch(event, event.clientX - rect.left, event.clientY - rect.top)
    } catch (error) {
      cancel()
      throw error
    }
  }

  for (const type of [
    'pointerdown',
    'pointermove',
    'pointerup',
    'pointercancel',
    'lostpointercapture'
  ] as const) {
    host.addEventListener(type, route, { capture: true, signal })
  }

  host.ownerDocument.defaultView?.addEventListener('blur', cancel, { signal })
  signal.addEventListener('abort', cancel, { once: true })

  return cancel
}
