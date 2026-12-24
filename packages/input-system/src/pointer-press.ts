import type { RawInputEvent } from '@asyra/utils'

type Subscribe = NonNullable<RawInputEvent['onPointerCancel']>

/** One mouse press can feed multiple mappings. Only its observers receive cancellation. */
export class PointerPress {
  private readonly listeners = new Set<Parameters<Subscribe>[0]>()

  constructor(readonly pointerId?: number) {}

  readonly subscribe: Subscribe = (listener) => {
    this.listeners.add(listener)

    return () => this.listeners.delete(listener)
  }

  matches(event: PointerEvent) {
    if (this.pointerId !== undefined) {
      return event.pointerId === this.pointerId
    }

    // Mouse-only hosts have no pointerdown identity.
    return !event.pointerType || event.pointerType === 'mouse'
  }

  async cancel() {
    const listeners = [...this.listeners]

    this.release()
    await Promise.all(
      listeners.map(async (listener) => listener('pointercancel'))
    )
  }

  release() {
    this.listeners.clear()
  }
}
