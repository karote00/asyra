import type { HarvestTarget, Point } from './harvester-session'

export const trayHeight = 0.782
export const basket = {
  halfWidth: 0.16,
  halfLength: 0.17,
  wallHeight: 0.044
} as const

/** Vertical support of the planted ellipsoid on a horizontal liner. */
export function fruitSupportHeight(target: HarvestTarget, roll: number) {
  return Math.hypot(
    target.halfHeight * Math.cos(roll),
    target.radius * Math.sin(roll)
  )
}

export function basketRestRoll(target: HarvestTarget, x: number) {
  if (target.halfHeight <= target.radius) {
    return 0
  }

  // The gripper opens over the tray. Resolve the upright unstable equilibrium inward.
  // IK roundoff at the centre line must not change direction across engines.
  return x < -1e-9
    ? (target.restRoll?.[0] ?? -Math.PI / 2)
    : (target.restRoll?.[1] ?? Math.PI / 2)
}

export function basketContactPose(
  target: HarvestTarget,
  release: Point,
  roll: number
): Point {
  const height = fruitSupportHeight(target, roll)
  // Integrate the rolling contact radius along the liner (Simpson's rule).
  const travel =
    (roll *
      (target.halfHeight + 4 * fruitSupportHeight(target, roll / 2) + height)) /
    6

  return [release[0] - travel, trayHeight + height, release[2]]
}

/** Coordinates are relative to the parked tray, including for pre-existing loads. */
export interface BasketItem {
  center: Point
  halfWidth: number
  halfDepth: number
  top: number
}

export interface BasketLanding {
  release: Point
  roll: number
  item: BasketItem
}

// The liner is a single supported layer. Reject uncertain contacts instead of
// simulating uncalibrated rebound, stacking or displacement of another fruit.
const separation = 0.002

export function basketLanding(
  target: HarvestTarget,
  release: Point,
  contents: readonly BasketItem[]
): BasketLanding | undefined {
  const [x, y, z] = release
  const { radiusXY, halfDepth } = target.retained ?? {
    radiusXY: Math.max(target.radius, target.halfHeight),
    halfDepth: target.radius
  }
  const roll = basketRestRoll(target, x)
  const center = basketContactPose(target, release, roll)

  if (
    ![
      ...release,
      ...center,
      roll,
      radiusXY,
      halfDepth,
      target.radius,
      target.halfHeight
    ].every(Number.isFinite) ||
    Math.min(target.radius, target.halfHeight, halfDepth, radiusXY) <= 0 ||
    Math.abs(roll) > Math.PI / 2 ||
    y < trayHeight + target.halfHeight ||
    y >= trayHeight + 0.13 ||
    center[1] >= trayHeight + basket.wallHeight - separation
  ) {
    return
  }

  // Vertical flight keeps x and z fixed. Throughout the tilt the centre moves
  // inward by at most the swept angle times the largest body support radius.
  // The retained calyx and cut stub rotate in XY, so their depth is invariant.
  const limit = x - roll * Math.max(target.halfHeight, target.radius)
  const left = Math.min(x, limit) - radiusXY - separation
  const right = Math.max(x, limit) + radiusXY + separation

  if (
    left <= -basket.halfWidth ||
    right >= basket.halfWidth ||
    Math.abs(z) + halfDepth + separation >= basket.halfLength
  ) {
    return
  }

  for (const item of contents) {
    if (
      ![...item.center, item.halfWidth, item.halfDepth, item.top].every(
        Number.isFinite
      ) ||
      item.halfWidth <= 0 ||
      item.halfDepth <= 0 ||
      item.top <= trayHeight
    ) {
      return
    }

    if (
      Math.abs(z - item.center[2]) <= halfDepth + item.halfDepth + separation &&
      left <= item.center[0] + item.halfWidth &&
      right >= item.center[0] - item.halfWidth
    ) {
      return
    }
  }

  return {
    release: [...release],
    roll,
    item: { center, halfWidth: radiusXY, halfDepth, top: center[1] + radiusXY }
  }
}

export type BasketLoad = 'empty' | 'nearFull' | 'full'

/** Simulated contents supplied at station entry, independent of this run's yield. */
export function initialLayer(load: BasketLoad, target: HarvestTarget) {
  if (load === 'empty') {
    return []
  }

  const profile = basketLanding(target, [0, trayHeight + 0.107, 0], [])

  if (
    !profile ||
    profile.item.halfWidth >= 0.043 ||
    profile.item.halfDepth >= 0.019
  ) {
    throw new Error('Unsupported preload geometry')
  }

  return [-0.115, 0, 0.115].flatMap((x) =>
    [-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12].flatMap((z) => {
      if (load === 'nearFull' && x === 0 && z === -0.12) {
        return []
      }

      return [
        {
          ...profile.item,
          center: [x, profile.item.center[1], z] as Point,
          roll: profile.roll
        }
      ]
    })
  )
}

/** A finite set of tray IK goals. Each solved release must be checked again. */
export function landingOptions(
  target: HarvestTarget,
  contents: readonly BasketItem[]
) {
  return [0, -0.09, 0.09].flatMap((x) =>
    [-0.12, -0.04, 0.04, 0.12, -0.08, 0, 0.08].flatMap((z) => {
      const release: Point = [x, trayHeight + 0.107, z]

      return basketLanding(target, release, contents) ? [release] : []
    })
  )
}
