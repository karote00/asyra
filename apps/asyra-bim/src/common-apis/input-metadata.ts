import type { RawInputEvent } from '@asyra/utils'

/** Supplement metadata absent from the current public mouse input transport. */
export function bindInputMetadata(canvas: HTMLCanvasElement) {
  let pointer: PointerEvent | undefined
  let wheelUnit = 1
  const pointerEvents = ['pointerdown', 'pointermove', 'pointerup'] as const

  const retain = (event: Event) => {
    pointer = event as PointerEvent
  }

  const wheel = (event: WheelEvent) => {
    wheelUnit = 1
    if (event.deltaMode === 1) {
      wheelUnit = 16
    } else if (event.deltaMode === 2) {
      wheelUnit = canvas.clientHeight
    }
  }

  pointerEvents.forEach((name) => canvas.addEventListener(name, retain, true))
  canvas.addEventListener('wheel', wheel, { capture: true, passive: true })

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

    wheelDelta: (raw: RawInputEvent) => raw.pointer.deltaY * wheelUnit,

    dispose() {
      pointerEvents.forEach((name) =>
        canvas.removeEventListener(name, retain, true)
      )
      canvas.removeEventListener('wheel', wheel, true)
      pointer = undefined
    }
  }
}
