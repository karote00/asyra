import {
  Quaternion,
  Vector3,
  type PerspectiveCamera,
  type Box3,
  type Matrix4
} from 'three'

// A repeated sample lattice has blind phases for lines parallel to its rows,
// columns or short diagonals. Keep the backing size fixed while choosing a
// lattice that avoids those directions. Angles apply in the view plane.
export const gridTilt = Math.atan(Math.SQRT2 / 16)
const tilts = [gridTilt, -gridTilt, gridTilt / 2, -gridTilt / 2]
const period = Math.PI / 4
const clearance = Math.PI / 180

interface Axis {
  vector: Vector3
  count: number
}

/** Aggregate long axes when the native batch updates its linear bounds.
 * The view basis is translation independent. Neither panning nor instance
 * translations change it. No scene traversal or position data is needed.
 */
export class SamplingDirections {
  private axes = new Map<number, Axis>()

  private orientation = new Quaternion()

  private dirty = true

  private tilt = gridTilt

  private readonly size = new Vector3()

  private readonly axis = new Vector3()

  private readonly weights = tilts.map(() => 0)

  createTracker() {
    const slots = new Map<number, number>()

    return (slot: number, box?: Box3, matrix?: Matrix4) => {
      const previous = slots.get(slot)

      if (previous !== undefined) {
        const entry = this.axes.get(previous)

        if (entry && --entry.count === 0) {
          this.axes.delete(previous)
        }

        slots.delete(slot)
        this.dirty = true
      }

      if (!box || !matrix) {
        return
      }

      const size = box.getSize(this.size)
      let longest = 0,
        second = 0,
        index = 0

      for (let i = 0; i < 3; i++) {
        const extent =
          size.getComponent(i) *
          this.axis.setFromMatrixColumn(matrix, i).length()

        if (extent > longest) {
          second = longest
          longest = extent
          index = i
        } else {
          second = Math.max(second, extent)
        }
      }

      if (!longest || longest < 16 * second) {
        return
      }

      const axis = this.axis.setFromMatrixColumn(matrix, index).normalize()
      // Quantize at finer than a tenth of a degree to share parallel axes.
      const key =
        (Math.round(axis.x * 1024) * 2049 + Math.round(axis.y * 1024)) * 2049 +
        Math.round(axis.z * 1024)

      slots.set(slot, key)
      const existing = this.axes.get(key)

      if (existing) {
        existing.count++
      } else {
        this.axes.set(key, { vector: axis.clone(), count: 1 })
      }

      this.dirty = true
    }
  }

  angle(camera: PerspectiveCamera) {
    if (!this.dirty && this.orientation.equals(camera.quaternion)) {
      return this.tilt
    }

    this.dirty = false
    this.orientation.copy(camera.quaternion)
    const view = camera.matrixWorldInverse.elements
    const weights = this.weights.fill(0)

    for (const { vector: v, count } of this.axes.values()) {
      const x = v.x * view[0] + v.y * view[4] + v.z * view[8]
      const y = v.x * view[1] + v.y * view[5] + v.z * view[9]
      const direction = Math.atan2(y, x)

      for (let i = 0; i < tilts.length; i++) {
        const a = direction + tilts[i]
        const distance = Math.abs(a - Math.round(a / period) * period)

        if (distance < clearance) {
          weights[i] += count * (1 - distance / clearance) * (x * x + y * y)
        }
      }
    }

    this.tilt = tilts[weights.indexOf(Math.min(...weights))]

    return this.tilt
  }
}
