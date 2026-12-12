import {
  aimPoses,
  harvestToolScale,
  type Point,
  type Session
} from '../../domain/harvester-session'
import { createHarvestClearance } from '../harvester-clearance'

const scale = (point: Point) => point.map((x) => x * harvestToolScale) as Point

export function targetPose(
  s: Session,
  i: number,
  pitch: number,
  tilt: number,
  roll: number
) {
  return Array.from(
    aimPoses(
      s,
      i,
      false,
      scale(i === 0 ? [0.24, -0.002, 0] : [0.333, -0.005, 0.01]),
      { pitch, tilt, roll }
    )
  ).find((t) => t.arms[i].elbow < 0)
}

export function screen(
  guard: ReturnType<typeof createHarvestClearance>,
  pose: Session
) {
  return guard.inspectPose(pose, pose, [0, 1])?.reason ?? null
}
