import {
  assertDimension,
  circularSegments,
  SolidBuilder,
  type Point,
  type SolidMesh
} from './solids.js'

/** Closed annular extrusion with smooth inner/outer normals and flat rims. */
export function annularMember(
  radius: number,
  innerRadius: number,
  height: number,
  tolerance: number
): SolidMesh {
  ;[radius, innerRadius, height].forEach(assertDimension)
  if (innerRadius >= radius) {
    throw new Error('Ring inner radius must be smaller than its outer radius')
  }

  const count = circularSegments(radius, tolerance)
  const mesh = new SolidBuilder()

  const point = (r: number, y: number, angle: number): Point => [
    r * Math.cos(angle),
    y,
    r * Math.sin(angle)
  ]

  for (let i = 0; i < count; i++) {
    const a = (i * 2 * Math.PI) / count,
      b = (((i + 1) % count) * 2 * Math.PI) / count
    const o0 = point(radius, 0, a),
      o1 = point(radius, 0, b),
      o2 = point(radius, height, b),
      o3 = point(radius, height, a)
    const i0 = point(innerRadius, 0, a),
      i1 = point(innerRadius, 0, b),
      i2 = point(innerRadius, height, b),
      i3 = point(innerRadius, height, a)
    const na: Point = [Math.cos(a), 0, Math.sin(a)],
      nb: Point = [Math.cos(b), 0, Math.sin(b)]
    const ia: Point = [-na[0], 0, -na[2]],
      ib: Point = [-nb[0], 0, -nb[2]]

    mesh.triangle(o0, o3, o2, [na, na, nb])
    mesh.triangle(o0, o2, o1, [na, nb, nb])
    mesh.triangle(i0, i1, i2, [ia, ib, ib])
    mesh.triangle(i0, i2, i3, [ia, ib, ia])
    mesh.quad(o3, i3, i2, o2)
    mesh.quad(o0, o1, i1, i0)
  }

  return mesh.finish()
}
