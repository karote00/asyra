import { intersectConvex, type PixelPoint } from './coverage-oracle.js'
import { clipPlane } from './visible-coverage.js'

export interface ProjectedFace {
  id: number
  polygon: readonly PixelPoint[]
  depth: readonly [number, number, number]
  /** Native projected endpoint depths, when retained by the source capture. */
  vertexDepth?: readonly [number, number, number]
  /** Original source patch edges, remapped to this projected triangle's winding. */
  boundaryMask?: number
  color: readonly [number, number, number]
}

/** Reconstruct the reference plane from captured source endpoints, not rounded GPU coefficients. */
export function vertexDepthFace(face: ProjectedFace): ProjectedFace {
  if (!face.vertexDepth) {
    throw new Error('Missing captured vertex depths')
  }

  const [a, b, c] = face.polygon
  const [za, zb, zc] = face.vertexDepth
  const ab = [b[0] - a[0], b[1] - a[1], zb - za]
  const ac = [c[0] - a[0], c[1] - a[1], zc - za]
  const determinant = ab[0] * ac[1] - ab[1] * ac[0]

  if (determinant === 0) {
    throw new Error(
      `Degenerate captured face ${JSON.stringify({ id: face.id, polygon: face.polygon, vertexDepth: face.vertexDepth })}`
    )
  }

  const dx = (ab[2] * ac[1] - ac[2] * ab[1]) / determinant
  const dy = (ab[0] * ac[2] - ac[0] * ab[2]) / determinant

  return { ...face, depth: [dx, dy, za - dx * a[0] - dy * a[1]] }
}

export function polygonArea(polygon: readonly PixelPoint[]) {
  if (polygon.length < 3) {
    return 0
  }

  const origin = polygon[0]
  let twiceArea = 0

  for (let i = 1; i + 1 < polygon.length; i++) {
    const p = polygon[i],
      q = polygon[i + 1]

    twiceArea +=
      (p[0] - origin[0]) * (q[1] - origin[1]) -
      (p[1] - origin[1]) * (q[0] - origin[0])
  }

  return Math.abs(twiceArea) / 2
}

/** Disjoint convex pieces of subject minus mask; repeated overlaps cannot double-subtract. */
export function subtractPolygon(
  subject: readonly PixelPoint[],
  mask: readonly PixelPoint[]
) {
  const outside: PixelPoint[][] = []
  let remainder = [...subject]

  for (let edge = 0; edge < mask.length && remainder.length > 2; edge++) {
    const a = mask[edge],
      b = mask[(edge + 1) % mask.length]

    if (a[0] === b[0] && a[1] === b[1]) {
      continue
    }

    const plane = [
      a[1] - b[1],
      b[0] - a[0],
      (b[1] - a[1]) * a[0] - (b[0] - a[0]) * a[1]
    ]
    const piece = clipPlane(
      remainder,
      plane.map((value) => -value)
    )

    if (polygonArea(piece) > 1e-14) {
      outside.push(piece)
    }

    remainder = clipPlane(remainder, plane)
  }

  return outside
}

export function resolvePixel(
  faces: readonly ProjectedFace[],
  x: number,
  y: number,
  background: readonly [number, number, number]
) {
  const pixel: PixelPoint[] = [
    [x, y],
    [x + 1, y],
    [x + 1, y + 1],
    [x, y + 1]
  ]
  const clipped = faces
    .map((face) => ({ ...face, polygon: intersectConvex(face.polygon, pixel) }))
    .filter((face) => polygonArea(face.polygon) > 1e-14)
  const color = [0, 0, 0]
  const visibleFaces: { id: number; area: number }[] = []
  let coverage = 0,
    maximumPieces = 0

  for (const face of clipped) {
    let pieces = [[...face.polygon]]

    for (const cover of clipped) {
      if (face.id === cover.id) {
        continue
      }

      const difference = face.depth.map((v, i) => v - cover.depth[i])
      const coincident = difference.every((v) => v === 0)

      if (coincident && cover.id > face.id) {
        continue
      }

      const mask = coincident
        ? cover.polygon
        : clipPlane(cover.polygon, difference)

      if (polygonArea(mask) < 1e-14) {
        continue
      }

      pieces = pieces.flatMap((piece) => subtractPolygon(piece, mask))
      maximumPieces = Math.max(maximumPieces, pieces.length)
      if (pieces.length > 256) {
        throw new Error('Reference visibility exceeds bounded workspace')
      }

      if (!pieces.length) {
        break
      }
    }

    const area = pieces.reduce((sum, piece) => sum + polygonArea(piece), 0)

    coverage += area
    if (area > 0) {
      visibleFaces.push({ id: face.id, area })
    }

    for (let channel = 0; channel < 3; channel++) {
      color[channel] += area * face.color[channel]
    }
  }

  if (!Number.isFinite(coverage) || coverage < -1e-8 || coverage > 1 + 1e-8) {
    throw new Error(
      'Reference coverage is not a valid visible-area partition: ' + coverage
    )
  }

  for (let channel = 0; channel < 3; channel++) {
    color[channel] += (1 - coverage) * background[channel]
  }

  return { color, coverage, maximumPieces, visibleFaces }
}
