// x lies along [011]/sqrt(2), depth along -[100]. The cubic speed is even
// under sign changes, so the same normal law applies on either side.
export function normalSpeed(x: number, z: number, slow: number, fast: number) {
  // The cubic fourth-power law reduces to this nonnegative square on [011].
  const difference = z * z - (x * x) / 2

  return slow + (fast - slow) * difference ** 2
}

/** Upper half of a symmetric convex section. Each row is nx, nz, offset, rate.
 * Translation of each supporting plane solves the planar front equation exactly.
 * Their intersection reconstructs the envelope of the exposed opening. */
export class SectionFront {
  readonly planes: Float64Array

  private readonly scratch: [Float64Array, Float64Array]

  constructor(
    readonly resolution: number,
    support: (x: number, z: number) => number,
    rate: (x: number, z: number) => number
  ) {
    this.planes = new Float64Array((resolution + 3) * 4)
    this.scratch = [
      new Float64Array(2 * (resolution + 8)),
      new Float64Array(2 * (resolution + 8))
    ]
    for (let i = 0; i <= resolution + 2; i++) {
      const angle = (i * Math.PI) / resolution
      let x = 2 * i === resolution ? 0 : Math.cos(angle)
      let z = i === resolution ? 0 : Math.sin(angle)

      if (i > resolution) {
        x = (i === resolution + 1 ? 1 : -1) * Math.sqrt(2 / 3)
        z = 1 / Math.sqrt(3)
      }

      this.planes.set([x, z, support(x, z), rate(x, z)], i * 4)
    }
  }

  get workingBytes() {
    return (
      this.planes.byteLength +
      this.scratch[0].byteLength +
      this.scratch[1].byteLength
    )
  }

  contour(time: number, width: number, thickness: number): number[] {
    // Clip the material section against the moving half-planes. The top face
    // is the fixed mask underside. Only the bath-connected front is returned.
    let [vertices, next] = this.scratch
    const half = width / 2

    vertices.set([-half, 0, half, 0, half, thickness, -half, thickness])
    let count = 4

    for (let k = 0; k < this.planes.length; k += 4) {
      const nx = this.planes[k],
        nz = this.planes[k + 1]
      const bound = this.planes[k + 2] + time * this.planes[k + 3]
      let written = 0
      let j = (count - 1) * 2
      let px = vertices[j],
        pz = vertices[j + 1]
      let prev = nx * px + nz * pz - bound

      for (j = 0; j < count * 2; j += 2) {
        const x = vertices[j],
          z = vertices[j + 1]
        const signed = nx * x + nz * z - bound

        if ((prev < 0 && signed > 0) || (prev > 0 && signed < 0)) {
          const f = prev / (prev - signed)

          next[written++] = px + f * (x - px)
          next[written++] = pz + f * (z - pz)
        }

        if (signed <= 0) {
          next[written++] = x
          next[written++] = z
        }

        px = x
        pz = z
        prev = signed
      }

      count = written / 2
      if (!count) {
        return []
      }

      const old = vertices

      vertices = next
      next = old
    }

    // Traverse from the left contact point around the etched surface to the
    // right contact. Clipping preserves the rectangle's winding.
    let left = 0
    let right = -Infinity

    for (let j = 0; j < count; j++) {
      if (
        vertices[2 * j] <= -half ||
        vertices[2 * j] >= half ||
        vertices[2 * j + 1] >= thickness
      ) {
        throw new Error('Etched front reached the material section boundary')
      }

      if (vertices[2 * j + 1] === 0) {
        right = Math.max(right, vertices[2 * j])
      }

      if (
        vertices[j * 2 + 1] === 0 &&
        (vertices[2 * left + 1] !== 0 || vertices[j * 2] < vertices[left * 2])
      ) {
        left = j
      }
    }

    const profile: number[] = []

    for (let i = 0; i < count; i++) {
      const j = (left - i + count) % count

      profile.push(vertices[2 * j], vertices[2 * j + 1])
      if (vertices[2 * j] === right && vertices[2 * j + 1] === 0) {
        break
      }
    }

    return profile
  }
}
