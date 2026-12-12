import {
  coverageImage,
  intersectConvex,
  type PixelPoint
} from './coverage-oracle.js'

export interface CoverageFace {
  polygon: readonly PixelPoint[]
  /** NDC depth = a * pixelX + b * pixelY + c. */
  depth: readonly [number, number, number]
  ink: number
  solid: number
}

export function clipPlane(
  polygon: readonly PixelPoint[],
  plane: readonly number[]
) {
  const result: PixelPoint[] = []

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length]
    const da = a[0] * plane[0] + a[1] * plane[1] + plane[2]
    const db = b[0] * plane[0] + b[1] * plane[1] + plane[2]

    if (da >= 0) {
      result.push(a)
    }

    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db)

      result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
    }
  }

  return result
}

/** Double-precision reference: resolve visibility in source polygons before pixel integration. */
export function visibleCoverage(
  faces: readonly CoverageFace[],
  width: number,
  height: number
) {
  if (new Set(faces.map((face) => face.solid)).size > 2) {
    throw new Error('This reference is bounded to two convex solids')
  }

  const admitted = faces.map((face) => ({
    ...face,
    polygon: clipPlane(
      clipPlane(face.polygon, [
        face.depth[0],
        face.depth[1],
        face.depth[2] + 1
      ]),
      [-face.depth[0], -face.depth[1], 1 - face.depth[2]]
    )
  }))
  const result = new Float64Array(width * height)

  for (const face of admitted) {
    if (!face.ink) {
      continue
    }

    const visible = coverageImage(face.polygon, width, height)

    for (const cover of admitted) {
      if (cover.solid === face.solid || cover.polygon.length < 3) {
        continue
      }

      const difference = face.depth.map((value, i) => value - cover.depth[i])

      // Coplanar overlapping solids are intentionally outside the candidate contract.
      if (difference.every((value) => Math.abs(value) < 1e-14)) {
        const overlap = intersectConvex(face.polygon, cover.polygon)
        const area = overlap.reduce((sum, p, i) => {
          const q = overlap[(i + 1) % overlap.length]

          return sum + p[0] * q[1] - q[0] * p[1]
        }, 0)

        if (Math.abs(area) > 1e-10) {
          throw new Error(
            'Coincident surfaces require a source ownership decision'
          )
        }

        continue
      }

      const hidden = coverageImage(
        clipPlane(intersectConvex(face.polygon, cover.polygon), difference),
        width,
        height
      )

      for (let i = 0; i < result.length; i++) {
        visible[i] -= hidden[i]
      }
    }

    for (let i = 0; i < result.length; i++) {
      result[i] += visible[i] * face.ink
    }
  }

  return result
}
