import { Vector3 } from 'three'
import type { HarvestTarget, Point } from './harvester-session'

// Rehearsal envelope; field calibration is required for a force or damage limit.
export const pedicelTravel = 0.015
const maxAngle = (35 * Math.PI) / 180

export interface PedicelBend {
  joint: Point
  tip: Point
}

/** Solve the two source links on the branch nearest the unloaded joint. */
export function solvePedicel(
  target: HarvestTarget,
  position: Point
): PedicelBend | undefined {
  if (!target.pedicel) {
    return
  }

  const tip = new Vector3(...position).sub(new Vector3(...target.center))

  if (tip.length() > pedicelTravel + 1e-9) {
    return
  }

  const root = new Vector3(...target.pedicel.root)
  const first = new Vector3(...target.pedicel.joint).sub(root)
  const rest = new Vector3(...target.cutSite).sub(root)
  const second = rest.clone().sub(first)
  const axis = rest.clone().add(tip)
  const distance = axis.length()
  const a = first.length(),
    b = second.length()

  if (distance <= Math.abs(a - b) || distance >= a + b) {
    return
  }

  axis.divideScalar(distance)
  const along = (a * a - b * b + distance * distance) / (2 * distance)
  const normal = first.clone().addScaledVector(axis, -first.dot(axis))

  if (normal.lengthSq() < 1e-16) {
    return
  }

  const joint = normal
    .normalize()
    .multiplyScalar(Math.sqrt(Math.max(0, a * a - along * along)))
    .addScaledVector(axis, along)
  const end = rest.add(tip).sub(joint)

  if (first.angleTo(joint) > maxAngle || second.angleTo(end) > maxAngle) {
    return
  }

  return { joint: joint.sub(first).toArray(), tip: tip.toArray() }
}
