import type { SpatialShape, SpatialVector } from '@asyra/render-engine'
import { readSpatialDescriptor, readSpatialShape } from './spatial-contract.js'
import {
  assertSpatialPosition,
  assertSpatialRotation,
  assertSpatialScale
} from './descriptor-validation.js'
import type { SpatialMesh } from './spatial-layer.js'

export interface SpatialBounds {
  readonly min: SpatialVector
  readonly max: SpatialVector
}

export type SpatialPlacement = Pick<
  SpatialMesh,
  'shape' | 'position' | 'rotation' | 'scale'
>
const placementFields = new Set(['shape', 'position', 'rotation', 'scale'])
const origin = [0, 0, 0] as const

interface PlacementState {
  pose: SpatialPlacement
  matrix: Float64Array
  linearBounds: SpatialBounds
  bounds: SpatialBounds
}

const boundsResult = (min: number[], max: number[]): SpatialBounds => ({
  min: min as unknown as SpatialVector,
  max: max as unknown as SpatialVector
})

/** Local extrema are retained by geometry; affine world extents use only the current pose. */
export class SpatialBoundsOwner {
  private local = new WeakMap<SpatialShape, SpatialBounds>()

  private readonly placements = new Map<string, PlacementState>()

  private readonly world = new Float64Array(12)

  private readonly instance = new Float64Array(12)

  private readonly combined = new Float64Array(12)

  private disposed = false

  /** Initial shape/pose admission, then only supplied fields for this placement. */
  updatePlacement(
    id: string,
    changes: Partial<SpatialPlacement>
  ): SpatialBounds {
    if (this.disposed) {
      throw new Error('Spatial bounds owner is disposed')
    }

    const previous = this.placements.get(id)
    const fields = Object.keys(changes)

    if (!id || fields.some((key) => !placementFields.has(key))) {
      throw new Error('Invalid spatial placement fields')
    }

    if (previous && !fields.length) {
      return previous.bounds
    }

    const hasPosition = fields.includes('position')
    const hasRotation = fields.includes('rotation')
    const hasScale = fields.includes('scale')
    const hasShape = fields.includes('shape')
    const position = hasPosition ? changes.position : previous?.pose.position
    const rotation = hasRotation ? changes.rotation : previous?.pose.rotation
    const scale = hasScale ? changes.scale : previous?.pose.scale

    if (!previous || hasPosition) {
      assertSpatialPosition(position)
    }

    if (!previous || hasRotation) {
      assertSpatialRotation(rotation)
    }

    if (!previous || hasScale) {
      assertSpatialScale(scale)
    }

    const shape =
      !previous || hasShape
        ? readSpatialShape(changes.shape)
        : previous.pose.shape
    const placedPosition = position as SpatialPlacement['position']
    const linearChanged = !previous || hasRotation || hasScale
    const matrix = linearChanged ? this.world : previous.matrix

    if (linearChanged) {
      compose(matrix, {
        position: placedPosition,
        rotation: rotation as SpatialPlacement['rotation'],
        scale
      })
    }

    let linearBounds = previous?.linearBounds

    if (!linearBounds || linearChanged || hasShape) {
      const min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity]

      this.include(this.localBounds(shape), matrix, min, max, origin)
      linearBounds = boundsResult(min, max)
    }

    const min = [
        linearBounds.min[0] + placedPosition[0],
        linearBounds.min[1] + placedPosition[1],
        linearBounds.min[2] + placedPosition[2]
      ],
      max = [
        linearBounds.max[0] + placedPosition[0],
        linearBounds.max[1] + placedPosition[1],
        linearBounds.max[2] + placedPosition[2]
      ]

    if (!min.every(Number.isFinite) || !max.every(Number.isFinite)) {
      throw new Error('Nonfinite spatial bounds')
    }

    const bounds = boundsResult(min, max)

    if (previous) {
      if (hasPosition) {
        previous.pose.position = placedPosition
      }

      if (hasRotation) {
        previous.pose.rotation = rotation as SpatialPlacement['rotation']
      }

      if (hasScale) {
        previous.pose.scale = scale
      }

      previous.pose.shape = shape
      if (linearChanged) {
        previous.matrix.set(matrix)
      }

      previous.matrix[9] = placedPosition[0]
      previous.matrix[10] = placedPosition[1]
      previous.matrix[11] = placedPosition[2]
      previous.linearBounds = linearBounds
      previous.bounds = bounds
    } else {
      this.placements.set(id, {
        pose: {
          shape,
          position: placedPosition,
          rotation: rotation as SpatialPlacement['rotation'],
          scale
        },
        matrix: new Float64Array(matrix),
        linearBounds,
        bounds
      })
    }

    return bounds
  }

  removePlacement(id: string): void {
    this.placements.delete(id)
  }

  measure(values: readonly SpatialMesh[]): SpatialBounds | null {
    if (this.disposed) {
      throw new Error('Spatial bounds owner is disposed')
    }

    const descriptors = values.map((value) => {
      const admitted = readSpatialDescriptor(value)

      if (admitted.kind !== 'mesh') {
        throw new Error('Expected a spatial mesh')
      }

      return admitted
    })

    if (!descriptors.length) {
      return null
    }

    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity]

    for (const descriptor of descriptors) {
      const bounds = this.localBounds(descriptor.shape)

      compose(this.world, descriptor)
      if (descriptor.instances) {
        for (const instance of descriptor.instances) {
          compose(this.instance, instance)
          for (let axis = 0; axis < 3; axis++) {
            for (let column = 0; column < 4; column++) {
              const offset = column * 3

              this.combined[axis + offset] =
                this.world[axis] * this.instance[offset] +
                this.world[axis + 3] * this.instance[offset + 1] +
                this.world[axis + 6] * this.instance[offset + 2] +
                (column === 3 ? this.world[axis + 9] : 0)
            }
          }

          this.include(bounds, this.combined, min, max)
        }
      } else {
        this.include(bounds, this.world, min, max)
      }
    }

    if (!min.every(Number.isFinite) || !max.every(Number.isFinite)) {
      throw new Error('Nonfinite spatial bounds')
    }

    return boundsResult(min, max)
  }

  private include(
    bounds: SpatialBounds,
    matrix: Float64Array,
    min: number[],
    max: number[],
    position?: SpatialVector
  ): void {
    const e = matrix
    const cx = bounds.min[0] / 2 + bounds.max[0] / 2,
      cy = bounds.min[1] / 2 + bounds.max[1] / 2,
      cz = bounds.min[2] / 2 + bounds.max[2] / 2
    const hx = bounds.max[0] / 2 - bounds.min[0] / 2,
      hy = bounds.max[1] / 2 - bounds.min[1] / 2,
      hz = bounds.max[2] / 2 - bounds.min[2] / 2

    // Compose first: intermediate axis-aligned boxes overestimate rotated instances.
    for (let axis = 0; axis < 3; axis++) {
      const center =
        e[axis] * cx +
        e[axis + 3] * cy +
        e[axis + 6] * cz +
        (position?.[axis] ?? e[axis + 9])
      const extent =
        Math.abs(e[axis]) * hx +
        Math.abs(e[axis + 3]) * hy +
        Math.abs(e[axis + 6]) * hz

      min[axis] = Math.min(min[axis], center - extent)
      max[axis] = Math.max(max[axis], center + extent)
    }
  }

  dispose(): void {
    this.disposed = true
    this.local = new WeakMap()
    this.placements.clear()
  }

  private localBounds(shape: SpatialShape): SpatialBounds {
    const existing = this.local.get(shape)

    if (existing) {
      return existing
    }

    let result: SpatialBounds

    if (shape.kind === 'triangles') {
      const min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity]

      for (let i = 0; i < shape.positions.length; i++) {
        const axis = i % 3

        min[axis] = Math.min(min[axis], shape.positions[i])
        max[axis] = Math.max(max[axis], shape.positions[i])
      }

      result = boundsResult(min, max)
    } else {
      const half =
        shape.kind === 'box'
          ? shape.size.map((n) => n / 2)
          : [
              shape.radius,
              shape.radius + (shape.kind === 'capsule' ? shape.length / 2 : 0),
              shape.radius
            ]

      result = boundsResult(
        half.map((n) => -n),
        half
      )
    }

    this.local.set(shape, result)

    return result
  }
}

/** A column-major affine transform, kept neutral to the render SDK. */
function compose(
  out: Float64Array,
  pose: Pick<SpatialMesh, 'position' | 'rotation' | 'scale'>
): void {
  const [x, y, z, w] = pose.rotation
  const xx = x * x * 2,
    yy = y * y * 2,
    zz = z * z * 2
  const xy = x * y * 2,
    xz = x * z * 2,
    yz = y * z * 2
  const wx = w * x * 2,
    wy = w * y * 2,
    wz = w * z * 2
  const sx = pose.scale?.[0] ?? 1,
    sy = pose.scale?.[1] ?? 1,
    sz = pose.scale?.[2] ?? 1

  out[0] = (1 - yy - zz) * sx
  out[1] = (xy + wz) * sx
  out[2] = (xz - wy) * sx
  out[3] = (xy - wz) * sy
  out[4] = (1 - xx - zz) * sy
  out[5] = (yz + wx) * sy
  out[6] = (xz + wy) * sz
  out[7] = (yz - wx) * sz
  out[8] = (1 - xx - yy) * sz
  out[9] = pose.position[0]
  out[10] = pose.position[1]
  out[11] = pose.position[2]
}
