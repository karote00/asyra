import {
  aimPoses,
  gripperEntry,
  harvestToolScale,
  initialSession,
  updateHeldFruit,
  type Arm,
  type Point,
  type Session
} from '../domain/harvester-session'

import type { HarvestContact } from './harvester-contact'

type Angles = readonly [number, number, number, number, number, number]

// Taught clearance waypoints in degrees: yaw, shoulder, elbow, forearm, tilt and wrist.
// Working poses below are solved against the operator's actual fruit and grasp offset.
const bladeApproach: readonly Angles[] = [
  [-25.881372, 48.474007, 82.210633, 47.338517, 7.737404, -20.154874],
  [87.329336, 37.087663, 24.516076, 1.894514, 1.301421, -47.637047],
  [71.654065, 26.241444, -63.994827, 40.54802, -21.769865, -106.865739],
  [72.796236, 19.057333, -72.499677, 30.986623, -21.789928, -90.752914],
  [67.779845, 16.368839, -75.799467, 33.136889, -22.827174, -102.440936],
  [62.574516, 12.233585, -65.219745, 35.745567, -9.984916, -86.208987],
  [62.79129, 7.423466, -63.567682, 42.621162, 0.108112, -88.464341],
  [63.865138, 6.592396, -64.292645, 42.911753, -0.025216, -89.992874]
]
const handApproach: readonly Angles[] = [
  [71.189281, 72.162658, -101.829609, 99.89355, 3.841925, 12.114944],
  [55.050714, 26.502354, -117.81105, 59.240896, 78.282159, -18.154175]
]
export const harvestStages = [
  'stageBlade',
  'support',
  'sever',
  'withdrawBlade',
  'carry',
  'deposit'
] as const

export type HarvestStage = (typeof harvestStages)[number]
export interface HarvestMotion {
  stage: HarvestStage
  path: Session[]
}
interface Obstruction {
  reason: string
  collision?: { arm: number; contact: HarvestContact }
}
type Check = (
  start: Session,
  end: Session
) => Generator<void, Obstruction | null>
type Stroke = (
  start: Session,
  i: number,
  value: number
) => Generator<void, Session>

function jointAngles([yaw, shoulder, elbow, forearm, tilt, wrist]: Angles) {
  return { yaw, shoulder, elbow, forearm, tilt, wrist }
}

type JointPose = Omit<Arm, 'tool' | 'stroke'>

function setJoints(session: Session, index: number, pose: JointPose) {
  const { tool, stroke } = session.arms[index]

  session.arms[index] = { ...pose, tool, stroke }
}

/** Preflight each proposed segment, without mutating the operator's live pose. */
export function* rehearseHarvest(
  start: Session,
  check: Check,
  toolStroke: Stroke
): Generator<
  HarvestStage,
  {
    stages: HarvestMotion[]
    blocked: string | null
    collision?: Obstruction['collision']
  }
> {
  const stages: HarvestMotion[] = harvestStages.map((stage) => ({
    stage,
    path: []
  }))
  const gripperArm = 0,
    blade = 1
  let current = start
  let blocked: string | null = null

  let collision: Obstruction['collision']

  function* sample<T>(
    stage: HarvestStage,
    work: Generator<void, T>
  ): Generator<HarvestStage, T> {
    let result = work.next()

    while (!result.done) {
      yield stage
      result = work.next()
    }

    return result.value
  }

  function* step(stage: HarvestStage, next: Session | undefined) {
    if (blocked) {
      return
    }

    if (!next) {
      blocked = 'path'

      return
    }

    const obstruction = yield* sample(stage, check(current, next))

    blocked = obstruction?.reason ?? null
    collision = obstruction?.collision
    if (!blocked) {
      stages[harvestStages.indexOf(stage)].path.push(next)
      current = next
    }

    yield stage
  }

  // Each grid point fixes both joint poses. A diagonal edge moves both arms on
  // the playback clock. Horizontal and vertical edges let one clear the other.
  function* coordinate(
    stage: HarvestStage,
    handPath: readonly JointPose[],
    bladePath: readonly JointPose[]
  ) {
    const exhausted = new Set<string>()
    let obstruction: Obstruction = { reason: 'path' }

    function* visit(
      from: Session,
      hand: number,
      cutter: number
    ): Generator<HarvestStage, Session[] | undefined> {
      if (hand === handPath.length && cutter === bladePath.length) {
        return []
      }

      const cell = hand + ',' + cutter

      const remaining = handPath.length - hand
      const direct = stage === 'carry' && remaining > 1
      const advances = [
        ...(direct ? [[remaining, 1]] : []),
        [1, 1],
        [0, 1],
        ...(direct ? [[remaining, 0]] : []),
        [1, 0]
      ]

      for (const [handAdvance, bladeAdvance] of advances) {
        const nextHand = hand + handAdvance
        const nextBlade = cutter + bladeAdvance

        if (
          nextHand > handPath.length ||
          nextBlade > bladePath.length ||
          exhausted.has(nextHand + ',' + nextBlade)
        ) {
          continue
        }

        const next = structuredClone(from)

        if (handAdvance) {
          setJoints(next, gripperArm, handPath[nextHand - 1])
        }

        if (bladeAdvance) {
          setJoints(next, blade, bladePath[nextBlade - 1])
        }

        updateHeldFruit(next)
        const reason = yield* sample(stage, check(from, next))

        if (reason) {
          if (reason.collision || !obstruction.collision) {
            obstruction = reason
          }

          continue
        }

        const rest = yield* visit(next, nextHand, nextBlade)

        if (rest) {
          return [next, ...rest]
        }
      }

      exhausted.add(cell)
    }

    const path = yield* visit(current, 0, 0)

    if (path) {
      stages[harvestStages.indexOf(stage)].path.push(...path)
      current = path.at(-1) ?? current
    } else {
      blocked = obstruction.reason
      collision = obstruction.collision
    }

    yield stage
  }

  if (
    !start.target?.pedicel ||
    start.fruit.holder !== null ||
    start.fruit.cut ||
    start.arms[gripperArm].tool !== 'gripper' ||
    start.arms[blade].tool !== 'shears' ||
    start.arms[gripperArm].stroke !== 0 ||
    start.arms[blade].stroke !== 0
  ) {
    return { stages: [], blocked: 'path' }
  }

  const neutral = initialSession(null).arms

  const scale = (v: Point) => v.map((x) => x * harvestToolScale) as Point

  const approach = bladeApproach.map(jointAngles)
  const shears = Array.from(
    aimPoses(current, blade, false, scale([0.333, -0.005, 0.01]), {
      pitch: -15,
      tilt: 0,
      roll: -90
    })
  ).find((p) => p.arms[blade].elbow < 0)

  if (!shears) {
    return { stages: [], blocked: 'path' }
  }

  const handRoute = handApproach.map(jointAngles)

  yield* coordinate('stageBlade', handRoute, [...approach, shears.arms[blade]])

  if (blocked) {
    return { stages: [], blocked, collision }
  }

  const hand = Array.from(
    aimPoses(current, gripperArm, false, scale([0.24, -0.002, 0]), {
      pitch: 75,
      tilt: 100,
      roll: 0
    })
  ).find((p) => p.arms[gripperArm].elbow < 0)

  yield* step('support', hand)
  if (blocked) {
    return { stages: [], blocked, collision }
  }

  const held = yield* sample('support', toolStroke(current, gripperArm, 100))

  yield* step('support', held.fruit.holder === gripperArm ? held : undefined)
  if (blocked) {
    return { stages: [], blocked, collision }
  }

  const cut = yield* sample('sever', toolStroke(current, blade, 16))

  yield* step('sever', cut.fruit.cut ? cut : undefined)
  if (blocked) {
    return { stages: [], blocked, collision }
  }

  yield* step(
    'withdrawBlade',
    yield* sample('withdrawBlade', toolStroke(current, blade, 0))
  )
  if (blocked) {
    return { stages: [], blocked, collision }
  }

  const arm = current.arms[blade]
  const pitch =
    ((arm.shoulder + arm.elbow + arm.forearm + arm.tilt) * Math.PI) / 180

  const exit = gripperEntry(
    current,
    blade,
    0.12 * Math.cos(pitch),
    0.12 * Math.sin(pitch)
  )

  if (!exit) {
    return { stages: [], blocked: 'withdraw' }
  }

  yield* coordinate('withdrawBlade', [handRoute[1]], [exit.arms[blade]])
  if (blocked) {
    return { stages: [], blocked, collision }
  }

  // Rejoin the cutter corridor from the actual loaded pose at the row.
  const retreat = [neutral[blade], ...approach, shears.arms[blade]]
  let join = 0

  for (; join < retreat.length; join++) {
    const candidate = structuredClone(current)

    setJoints(candidate, blade, retreat[join])
    const contact = yield* sample('carry', check(current, candidate))

    if (!contact) {
      break
    }

    collision = contact.collision
  }

  if (join === retreat.length) {
    return { stages: [], blocked: 'withdraw', collision }
  }

  collision = undefined

  // The signed radial IK solution delivers the fruit over the shoulder to the basket.
  const tray = Array.from(
    aimPoses(current, gripperArm, true, undefined, {
      pitch: -50,
      tilt: 45,
      roll: 90,
      overShoulder: true,
      basketHeight: 0.107
    })
  ).find((p) => p.arms[gripperArm].elbow > 0)

  if (!tray) {
    return { stages: [], blocked: 'path' }
  }

  const cutterReturn = retreat.slice(1, join + 1).reverse()

  yield* coordinate(
    'carry',
    [handRoute[0], neutral[gripperArm], tray.arms[gripperArm]],
    cutterReturn
  )
  if (blocked) {
    return { stages: [], blocked, collision }
  }

  const released = yield* sample('deposit', toolStroke(current, gripperArm, 0))

  yield* step('deposit', released.fruit.placed ? released : undefined)
  if (blocked) {
    return { stages: [], blocked, collision }
  }

  yield* coordinate('deposit', [neutral[gripperArm]], [neutral[blade]])

  return { stages: blocked ? [] : stages, blocked, collision }
}
