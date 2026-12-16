import * as kinematics from '../../../domain/kinematic-algebra'
import type { ConvexShape, DistanceEvidence } from '../convex-query'
import { localPoint } from '../mesh-index'

export const ops = kinematics.poseOperations(kinematics.intervalAlgebra)

export interface Packet {
  shapes: readonly [ConvexShape, ConvexShape]
  a: DistanceEvidence['witnessA']
  b: DistanceEvidence['witnessB']
  upper: number
}

export function transport(
  packet: Packet,
  a: ConvexShape,
  b: ConvexShape,
  tick: () => void
) {
  tick()
  if (
    packet.shapes[0].geometry !== a.geometry ||
    packet.shapes[1].geometry !== b.geometry
  ) {
    throw new Error('Changed ordered geometry')
  }

  tick()
  const la = localPoint(packet.shapes[0].pose, packet.a)

  tick()
  const lb = localPoint(packet.shapes[1].pose, packet.b)

  tick()
  const wa = ops.add(a.pose.position, ops.rotate(a.pose.rotation, la))

  tick()
  const wb = ops.add(b.pose.position, ops.rotate(b.pose.rotation, lb))

  tick()
  const upper = ops.norm(ops.sub(wa, wb))[1]

  return { a: wa, b: wb, upper }
}
