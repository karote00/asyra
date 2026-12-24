import type { RawInputEvent } from '@asyra/utils'

export interface WheelInput {
  point: { x: number; y: number }
  delta: { x: number; y: number }
  deltaMode: number | undefined
  modifiers: RawInputEvent['modifiers']
}

/** Retain subpixel pointer coordinates and interpret wheel units for BIM. */
export function bindInputMetadata(canvas: HTMLCanvasElement) {
  let pointer: PointerEvent | undefined
  const pointerEvents = ['pointerdown', 'pointermove', 'pointerup'] as const

  const retain = (event: Event) => {
    pointer = event as PointerEvent
  }

  pointerEvents.forEach((name) => canvas.addEventListener(name, retain, true))

  return {
    point(raw: RawInputEvent) {
      const native = pointer

      pointer = undefined
      // Compatibility MouseEvent coordinates are integers. Consume only the
      // matching native event; synthetic mouse-only input retains its own data.
      if (
        native &&
        Math.trunc(native.clientX) === raw.pointer.clientX &&
        Math.trunc(native.clientY) === raw.pointer.clientY
      ) {
        return { x: native.clientX, y: native.clientY }
      }

      return { x: raw.pointer.clientX, y: raw.pointer.clientY }
    },

    wheel(raw: RawInputEvent): WheelInput {
      const { clientX, clientY, deltaMode, deltaX, deltaY } = raw.pointer
      const unit = deltaMode === 1 ? 16 : 1

      return {
        point: { x: clientX, y: clientY },
        deltaMode,
        delta: {
          x: deltaX * (deltaMode === 2 && deltaX ? canvas.clientWidth : unit),
          y: deltaY * (deltaMode === 2 && deltaY ? canvas.clientHeight : unit)
        },
        modifiers: raw.modifiers
      }
    },

    dispose() {
      pointerEvents.forEach((name) =>
        canvas.removeEventListener(name, retain, true)
      )
      pointer = undefined
    }
  }
}
