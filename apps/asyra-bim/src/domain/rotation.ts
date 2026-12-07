import type { Member } from './member.js'

/** Intrinsic XYZ angles in degrees; canonical storage remains a unit quaternion. */
export function rotationDegrees(
  q: Member['rotation']
): [number, number, number] {
  const [x, y, z, w] = q
  const sine = Math.max(-1, Math.min(1, 2 * (x * z + y * w)))
  let rx: number, rz: number

  if (Math.abs(sine) < 1 - 1e-12) {
    rx = Math.atan2(2 * (x * w - y * z), 1 - 2 * (x * x + y * y))
    rz = Math.atan2(2 * (z * w - x * y), 1 - 2 * (y * y + z * z))
  } else {
    rx = Math.atan2(2 * (y * z + x * w), 1 - 2 * (x * x + z * z))
    rz = 0
  }

  return [rx, Math.asin(sine), rz].map((v) => (v * 180) / Math.PI) as [
    number,
    number,
    number
  ]
}

export function rotationFromDegrees(
  values: readonly number[]
): Member['rotation'] {
  if (values.length !== 3 || !values.every(Number.isFinite)) {
    throw new Error('Rotation requires three finite angles')
  }

  const [x, y, z] = values.map((v) => (v * Math.PI) / 360)
  const sx = Math.sin(x),
    cx = Math.cos(x),
    sy = Math.sin(y),
    cy = Math.cos(y),
    sz = Math.sin(z),
    cz = Math.cos(z)

  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz
  ]
}
