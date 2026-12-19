import type { Box3, Matrix4 } from 'three'
import type { SlotBounds } from './slot-bounds.js'

/** Keep double precision slot positions independently of the Float32 GPU buffer.
 * Detached objects are only accessor views while the instance owns its pose. */
export class SlotCoordinates {
  private readonly pending: Uint8Array

  private readonly values: Float64Array

  private readonly linear: Float64Array

  constructor(capacity: number, previous?: SlotCoordinates) {
    this.pending = new Uint8Array(capacity)
    this.values = new Float64Array(capacity * 3)
    this.linear = new Float64Array(capacity * 6)
    if (previous) {
      this.pending.set(previous.pending)
      this.values.set(previous.values)
      this.linear.set(previous.linear)
    }
  }

  reset(slot: number) {
    this.pending[slot] = 0
  }

  bind(slot: number, box: Box3) {
    box.min.toArray(this.linear, 6 * slot)
    box.max.toArray(this.linear, 6 * slot + 3)
  }

  write(
    indices: readonly number[],
    slots: readonly number[],
    a: number,
    b: number,
    first: Float64Array,
    second: Float64Array,
    buffer: Float32Array,
    bounds: SlotBounds,
    uploads: number[]
  ) {
    const mask = (1 << a) | (1 << b)

    for (let i = 0; i < indices.length; i++) {
      const slot = slots[i],
        j = indices[i],
        x = first[j],
        y = second[j]

      this.values[slot * 3 + a] = x
      this.values[slot * 3 + b] = y
      this.pending[slot] |= mask
      buffer[slot * 16 + 12 + a] = x
      buffer[slot * 16 + 12 + b] = y
      bounds.setAxes(slot, this.linear, a, b, x, y)
      uploads.push(slot)
    }
  }

  /** Synchronize a detached logical object only for an actual native read
   * or ownership transition. Slot bounds and GPU values are already current. */
  take(slot: number, matrix: Matrix4) {
    const mask = this.pending[slot]

    if (!mask) {
      return
    }

    this.pending[slot] = 0
    for (let i = 0; i < 3; i++) {
      if (mask & (1 << i)) {
        matrix.elements[12 + i] = this.values[slot * 3 + i]
      }
    }

    return { matrix, mask }
  }
}
