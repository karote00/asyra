import type { Cubic } from '../geometry/loft.js'
import { cubicValue } from '../geometry/loft.js'
import type { Member } from '../domain/member.js'
import { member } from './members.js'

const upperX: Cubic = [4.3, 4, 2.6, 1.4]
const upperZ: Cubic = [4.2, 4, 3.2, 2.2]
const lowerHeight = 83.4,
  upperHeight = 128
const tangentX = 4.3 + (0.3 * lowerHeight) / upperHeight
const tangentZ = 4.2 + (0.2 * lowerHeight) / upperHeight

/** Rounded shoulders and recessed inner face follow Highway Engineering Fig. 4.8. */
function section(): readonly (readonly [number, number])[] {
  const corners = [
    [-1, -0.58],
    [0.55, -1],
    [1, -0.7],
    [1.16, 0],
    [1, 0.7],
    [0.55, 1],
    [-1, 0.58]
  ]
  const curved = corners.flatMap((p, i) => {
    const before = corners[(i + corners.length - 1) % corners.length],
      after = corners[(i + 1) % corners.length]
    const a = p.map((n, axis) => n + (before[axis] - n) * 0.2)
    const b = p.map((n, axis) => n + (after[axis] - n) * 0.2)

    return Array.from({ length: 9 }, (_, j) => {
      const t = j / 8,
        u = 1 - t

      return [
        u * u * a[0] + 2 * u * t * p[0] + t * t * b[0],
        u * u * a[1] + 2 * u * t * p[1] + t * t * b[1]
      ] as const
    })
  })

  return curved.flatMap((a, i) => {
    const b = curved[(i + 1) % curved.length]
    const count = Math.max(
      1,
      Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.12)
    )

    return Array.from(
      { length: count },
      (_, j) =>
        [
          a[0] + ((b[0] - a[0]) * j) / count,
          a[1] + ((b[1] - a[1]) * j) / count
        ] as const
    )
  })
}

const pylonProfile = section()
const socketPoint = pylonProfile.reduce((best, point) =>
  Math.hypot(point[0] - 0.55, point[1] - 1) <
  Math.hypot(best[0] - 0.55, best[1] - 1)
    ? point
    : best
)

export function pylonAnchor(
  y: number,
  direction: number,
  side: number
): readonly [number, number, number] {
  const t = (y - 72) / upperHeight
  const rx = cubicValue(upperX, t),
    rz = cubicValue(upperZ, t)

  return [direction * rx * (1 + socketPoint[0]), y, side * rz * socketPoint[1]]
}

export function sculptedPylon(out: Member[]): void {
  const profile = pylonProfile

  for (const sign of [-1, 1]) {
    const contour =
      sign === 1 ? profile : profile.map(([x, z]) => [-x, z] as const).reverse()

    out.push(
      member(
        `Sculpted mast - longitudinal branch ${sign}`,
        'tower-leg',
        {
          kind: 'profile-loft',
          height: lowerHeight,
          centerX: [25, 17, tangentX, 4.3].map(
            (v) => sign * v
          ) as unknown as Cubic,
          centerZ: [0, 0, 0, 0],
          radiusX: [7, 6, tangentX, 4.3],
          radiusZ: [6.5, 5.5, tangentZ, 4.2],
          profile: contour,
          tolerance: 0.01
        },
        [0, -11.4, 0],
        0xd8d8cf
      )
    )
    out.push(
      member(
        `Sculpted mast - upper half ${sign}`,
        'tower-shaft',
        {
          kind: 'profile-loft',
          height: upperHeight,
          centerX: upperX.map((v) => sign * v) as unknown as Cubic,
          centerZ: [0, 0, 0, 0],
          radiusX: upperX,
          radiusZ: upperZ,
          profile: contour,
          tolerance: 0.01
        },
        [0, 72, 0],
        0xd8d8cf
      )
    )
  }
}
