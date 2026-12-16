import { expect } from 'vitest'
import { IDENTITY_POSE, type Vec3 } from '../../../domain/math'
import type { MeshGeometry } from '../../../domain/part-geometry'
import * as kinematics from '../../../domain/kinematic-algebra'
import type { ConvexShape, DistanceEvidence } from '../convex-query'

export const ops = kinematics.poseOperations(kinematics.intervalAlgebra)

export const shape = (
  geometry: MeshGeometry,
  position: Vec3 = [0, 0, 0]
): ConvexShape => ({
  geometry,
  pose: ops.fromPose({ ...IDENTITY_POSE, position })
})

export function ordered(evidence: DistanceEvidence) {
  expect(Number.isFinite(evidence.lower)).toBe(true)
  expect(Number.isFinite(evidence.upper)).toBe(true)
  expect(evidence.lower).toBeGreaterThanOrEqual(0)
  expect(evidence.upper).toBeGreaterThanOrEqual(evidence.lower)
}
