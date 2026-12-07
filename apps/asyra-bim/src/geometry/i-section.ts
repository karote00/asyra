import { assertDimension, SolidBuilder, type Point } from './solids.js'

export interface ISection {
  readonly width: number
  readonly depth: number
  readonly height: number
  readonly web: number
  readonly flange: number
}

export function admitISection(section: ISection): void {
  const { width, depth, height, web, flange } = section

  ;[width, depth, height, web, flange].forEach(assertDimension)
  if (web >= width || 2 * flange >= depth) {
    throw new Error(
      'Web must be narrower than the section and flanges must leave a positive web height'
    )
  }
}

/** One boundary extrusion; section recesses remain empty, without internal faces. */
export function iSection(section: ISection) {
  admitISection(section)
  const { width, depth, height, web, flange } = section
  const x = width / 2,
    z = depth / 2,
    w = web / 2,
    f = z - flange
  const polygon = [
    [-x, -z],
    [x, -z],
    [x, -f],
    [w, -f],
    [w, f],
    [x, f],
    [x, z],
    [-x, z],
    [-x, f],
    [-w, f],
    [-w, -f],
    [-x, -f]
  ]

  const point = (i: number, y: number): Point => [
    polygon[i][0],
    y,
    polygon[i][1]
  ]

  const cross = (a: number[], b: number[], c: number[]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

  const mesh = new SolidBuilder()
  const pending = polygon.map((_, i) => i)

  while (pending.length > 2) {
    const ear = pending.findIndex((b, j) => {
      const a = pending[(j + pending.length - 1) % pending.length],
        c = pending[(j + 1) % pending.length]

      if (cross(polygon[a], polygon[b], polygon[c]) <= 0) {
        return false
      }

      return !pending.some(
        (p) =>
          p !== a &&
          p !== b &&
          p !== c &&
          cross(polygon[a], polygon[b], polygon[p]) >= 0 &&
          cross(polygon[b], polygon[c], polygon[p]) >= 0 &&
          cross(polygon[c], polygon[a], polygon[p]) >= 0
      )
    })

    if (ear < 0) {
      throw new Error('Unable to triangulate the admitted I-section')
    }

    const a = pending[(ear + pending.length - 1) % pending.length],
      b = pending[ear],
      c = pending[(ear + 1) % pending.length]

    mesh.triangle(point(a, 0), point(b, 0), point(c, 0))
    mesh.triangle(point(c, height), point(b, height), point(a, height))
    pending.splice(ear, 1)
  }

  for (let i = 0; i < polygon.length; i++) {
    const j = (i + 1) % polygon.length

    mesh.quad(point(i, 0), point(i, height), point(j, height), point(j, 0))
  }

  return mesh.finish()
}
