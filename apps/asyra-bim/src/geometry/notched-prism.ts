import {
  assertDimension,
  SolidBuilder,
  type Point,
  type SolidMesh
} from './solids.js'

/** Unit section with two orthogonal setbacks at each corner, counterclockwise in XZ. */
export function notchedSection(
  ratio: number
): readonly (readonly [number, number])[] {
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio >= 0.25) {
    throw new Error('Corner ratio must be between zero and one quarter')
  }

  const side = [
    [-0.5 + 2 * ratio, -0.5],
    [0.5 - 2 * ratio, -0.5],
    [0.5 - 2 * ratio, -0.5 + ratio],
    [0.5 - ratio, -0.5 + ratio],
    [0.5 - ratio, -0.5 + 2 * ratio]
  ]

  return Array.from({ length: 4 }, (_, face) =>
    side.map(([x, z]) => {
      for (let i = 0; i < face; i++) {
        ;[x, z] = [-z, x]
      }

      return [x, z] as const
    })
  ).flat()
}

export function notchedPrism(
  width: number,
  depth: number,
  height: number,
  topWidth: number,
  topDepth: number,
  cornerRatio: number
): SolidMesh {
  ;[width, depth, height, topWidth, topDepth].forEach(assertDimension)
  const section = notchedSection(cornerRatio)
  const mesh = new SolidBuilder()

  for (let i = 0; i < section.length; i++) {
    const [x, z] = section[i],
      [u, v] = section[(i + 1) % section.length]
    const a: Point = [x * width, 0, z * depth],
      b: Point = [u * width, 0, v * depth]
    const c: Point = [u * topWidth, height, v * topDepth],
      d: Point = [x * topWidth, height, z * topDepth]

    mesh.triangle([0, 0, 0], a, b)
    mesh.triangle([0, height, 0], c, d)
    mesh.quad(a, d, c, b)
  }

  return mesh.finish()
}
