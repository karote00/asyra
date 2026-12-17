import * as kinematics from '../../../domain/kinematic-algebra'
import type { ConvexShape, DistanceEvidence } from '../convex-query'
import { localPoint } from '../mesh-index'

export const ops = kinematics.poseOperations(kinematics.intervalAlgebra)

export interface Packet {
  shapes: readonly [ConvexShape, ConvexShape]
  evidence: DistanceEvidence
  segment: number
  time: number
  boundary: number
}

export function transportBackward(
  source: Packet,
  target: {
    shapes: readonly [ConvexShape, ConvexShape]
    segment: number
    time: number
    boundary: number
  },
  tick: () => void
) {
  tick()
  if (
    source.segment !== target.segment + 1 ||
    source.boundary !== target.boundary ||
    source.time !== source.boundary ||
    target.time >= source.time ||
    source.evidence.penetration ||
    source.shapes.some(
      (shape, side) => shape.geometry !== target.shapes[side].geometry
    )
  ) {
    throw new Error('Invalid adjacent source provenance')
  }

  tick()
  const a = localPoint(source.shapes[0].pose, source.evidence.witnessA)

  tick()
  const b = localPoint(source.shapes[1].pose, source.evidence.witnessB)

  tick()
  const wa = ops.add(
    target.shapes[0].pose.position,
    ops.rotate(target.shapes[0].pose.rotation, a)
  )

  tick()
  const wb = ops.add(
    target.shapes[1].pose.position,
    ops.rotate(target.shapes[1].pose.rotation, b)
  )

  tick()

  return { a: wa, b: wb, upper: ops.norm(ops.sub(wa, wb))[1] }
}
