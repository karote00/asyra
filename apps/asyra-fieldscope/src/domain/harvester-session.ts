import { solvePedicel, type PedicelBend } from './harvester-pedicel'
// Metric, kinematic commissioning model. Angles and tool travel are operator commands.
export const stations = [
  'leftFront',
  'leftRear',
  'rightFront',
  'rightRear'
] as const

export type Station = (typeof stations)[number]
export const armLimits = {
  yaw: 180,
  shoulder: 110,
  elbow: 172,
  forearm: 165,
  tilt: 100,
  wrist: 180
}
export const legLimits = { spread: 45, hip: 95, knee: 135, ankle: 95 }

export type ArmJoint = keyof typeof armLimits
export type LegJoint = keyof typeof legLimits
export type Tool = 'gripper' | 'shears' | 'empty'
export type Arm = Record<ArmJoint, number> & { tool: Tool; stroke: number }
export type Leg = Record<LegJoint, number>
export type Point = [number, number, number]
export interface HarvestTarget {
  center: Point
  pedicel?: { root: Point; joint: Point }
  cutSite: Point
  radius: number
  halfHeight: number
  restRoll?: readonly [number, number]
}
export const trayHeight = 0.782
export const basket = {
  halfWidth: 0.16,
  halfLength: 0.17,
  wallHeight: 0.044
} as const
export const lengths = [0.411, 0.408, 0.381] as const
export const socketOffset = 0.066
const rad = Math.PI / 180

export const fingerAngle = (stroke: number) => 10 - 0.44 * stroke

export const harvestToolScale = 0.52
export const gripX = 0.205 * harvestToolScale
const cutterX = 0.281 * harvestToolScale
export const thighLength = 0.32
export const shinLength = 0.205
export const stride = 0.27
// Conservative half-extents of the four walking soles over a complete gait, in metres.
export const walkingFootprint = { halfWidth: 0.48, halfLength: 0.86 } as const

export function armBase(i: number): Point {
  return [
    i < 2 ? 0.205 : -0.205,
    i % 2 === 0 ? 0.83 : 1.1,
    i % 2 === 0 ? -0.28 : 0.28
  ]
}

export function legBase(i: number): Point {
  return [i < 2 ? 0.31 : -0.31, 0.635, i % 2 === 0 ? -0.4 : 0.4]
}

export function gait(phase: number, i: number): Leg {
  const p = (((phase + [0, 0.5, 0.75, 0.25][i]) % 1) + 1) % 1
  const swing = p < 0.25
  const t = swing ? p / 0.25 : (p - 0.25) / 0.75
  const dz = swing ? stride * (-0.375 + 0.75 * t) : stride * (0.375 - 0.75 * t)
  const height = 0.463 - (swing ? 0.07 * Math.sin(Math.PI * t) : 0)
  const bend = Math.acos(
    (height * height + dz * dz - thighLength ** 2 - shinLength ** 2) /
      (2 * thighLength * shinLength)
  )
  const knee = bend / rad
  const hip =
    (Math.atan2(-dz, height) -
      Math.atan2(
        shinLength * Math.sin(bend),
        thighLength + shinLength * Math.cos(bend)
      )) /
    rad

  return { spread: 0, hip, knee, ankle: -hip - knee }
}

export function initialSession(target: HarvestTarget | null) {
  return {
    arms: stations.map((_, i): Arm => ({
      yaw: i % 2 === 0 ? 90 : -90,
      shoulder: 78,
      elbow: -145,
      forearm: 105,
      tilt: 0,
      wrist: 0,
      tool: i % 2 === 0 ? 'gripper' : 'shears',
      stroke: 0
    })),
    legs: stations.map((_, i) => gait(0, i)),
    phase: 0,
    target,
    fruit: {
      position: target ? ([...target.center] as Point) : ([0, 0, 0] as Point),
      contactStroke: null as number | null,
      supportPose: null as Arm | null,
      bend: null as PedicelBend | null,
      gripOffset: [gripX, 0, 0] as Point,
      cut: false,
      holder: null as number | null,
      roll: 0,
      settling: false,
      placed: false
    }
  }
}

export type Session = ReturnType<typeof initialSession>

export function inBasket(s: Session, p: Point) {
  return (
    Math.abs(p[0]) + (s.target?.radius ?? 0) < basket.halfWidth &&
    Math.abs(p[2] - s.phase * stride) + (s.target?.radius ?? 0) <
      basket.halfLength &&
    p[1] >= trayHeight &&
    p[1] < trayHeight + 0.13
  )
}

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
  return x < 0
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

function rotateZ([x, y, z]: Point, a: number): Point {
  return [
    x * Math.cos(a) - y * Math.sin(a),
    x * Math.sin(a) + y * Math.cos(a),
    z
  ]
}

function rotateX([x, y, z]: Point, a: number): Point {
  return [
    x,
    y * Math.cos(a) - z * Math.sin(a),
    y * Math.sin(a) + z * Math.cos(a)
  ]
}

function rotateY([x, y, z]: Point, a: number): Point {
  return [
    x * Math.cos(a) + z * Math.sin(a),
    y,
    -x * Math.sin(a) + z * Math.cos(a)
  ]
}

function sum(a: Point, b: Point): Point {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

function frame(s: Session, i: number) {
  const a = s.arms[i],
    yaw = a.yaw * rad,
    roll = a.wrist * rad
  let angle = 0
  let end: Point = [0, 0, 0]

  for (const [k, v] of [a.shoulder, a.elbow, a.forearm].entries()) {
    angle += v * rad
    end = sum(end, rotateZ([lengths[k], 0, 0], angle))
  }

  angle += a.tilt * rad
  end = sum(end, rotateZ([socketOffset, 0, 0], angle))
  const base = armBase(i)

  base[2] += stride * s.phase

  return { origin: sum(base, rotateY(end, yaw)), angle, yaw, roll }
}

export function toolPoint(s: Session, i: number, p: Point): Point {
  const f = frame(s, i)

  return sum(f.origin, rotateY(rotateZ(rotateX(p, f.roll), f.angle), f.yaw))
}

function local(s: Session, i: number, p: Point) {
  const f = frame(s, i)

  return rotateX(
    rotateZ(
      rotateY(p.map((v, k) => v - f.origin[k]) as Point, -f.yaw),
      -f.angle
    ),
    -f.roll
  )
}

export function harvestCutPoint(s: Session): Point {
  if (!s.target) {
    throw new Error('Missing harvest target')
  }

  return s.fruit.bend
    ? sum(s.target.cutSite, s.fruit.bend.tip)
    : s.target.cutSite
}

export function updateHeldFruit(s: Session) {
  const { holder, gripOffset } = s.fruit

  if (holder === null) {
    return
  }

  const position = toolPoint(s, holder, gripOffset)

  if (s.fruit.cut) {
    s.fruit.position = position
  } else if (s.target?.pedicel && s.fruit.supportPose) {
    s.fruit.position = position
    s.fruit.bend = solvePedicel(s.target, position) ?? null
  }
}

/** Command an absolute displacement in the support shoulder frame. */
export function bendSupportedFruit(
  s: Session,
  i: number,
  inward: number,
  down = 0,
  side = 0
) {
  if (
    ![down, inward, side].every(Number.isFinite) ||
    !s.target?.pedicel ||
    s.fruit.holder !== i ||
    !s.fruit.supportPose ||
    s.fruit.cut
  ) {
    return false
  }

  const origin = structuredClone(s)

  origin.arms[i] = { ...s.fruit.supportPose, stroke: s.arms[i].stroke }
  const yaw = origin.arms[i].yaw * rad
  const base = armBase(i)
  const dx = s.target.center[0] - base[0]
  const dz = s.target.center[2] - base[2] - s.phase * stride
  const radial = dx * Math.cos(yaw) - dz * Math.sin(yaw)
  const lateral = dx * Math.sin(yaw) + dz * Math.cos(yaw)
  const squared = (radial - inward) ** 2 + (lateral + side) ** 2 - lateral ** 2

  if (squared <= 0) {
    return false
  }

  const reach = Math.sqrt(squared)
  const rest = inward === 0 && down === 0 && side === 0
  const next = rest ? origin : gripperEntry(origin, i, radial - reach, down)

  if (!next) {
    return false
  }

  if (side !== 0) {
    next.arms[i].yaw +=
      (Math.atan2(lateral, reach) -
        Math.atan2(lateral + side, radial - inward)) /
      rad
    if (Math.abs(next.arms[i].yaw) > armLimits.yaw) {
      return false
    }
  }

  const position = toolPoint(next, i, s.fruit.gripOffset)
  const bend = solvePedicel(s.target, position)

  if (!bend) {
    return false
  }

  s.arms[i] = next.arms[i]
  s.fruit.position = position
  s.fruit.bend = rest ? null : bend

  return true
}

export function poseArm(s: Session, i: number, j: ArmJoint, value: number) {
  if (!Number.isFinite(value) || (s.fruit.holder === i && !s.fruit.cut)) {
    return
  }

  s.arms[i][j] = Math.max(-armLimits[j], Math.min(armLimits[j], value))
  updateHeldFruit(s)
}

export function advance(
  s: Session,
  delta: number,
  travel: { min: number; max: number }
) {
  if (!Number.isFinite(delta) || s.fruit.holder !== null) {
    return
  }

  const next = Math.max(
    travel.min / stride,
    Math.min(travel.max / stride, s.phase + delta)
  )

  if (next === s.phase) {
    return
  }

  if (s.fruit.placed) {
    s.fruit.position[2] += (next - s.phase) * stride
  }

  s.phase = next
  s.legs = stations.map((_, i) => gait(s.phase, i))
}

export function equip(s: Session, i: number, tool: Tool) {
  const a = s.arms[i]

  if (s.fruit.holder !== null || (tool === 'empty') === (a.tool === 'empty')) {
    return
  }

  a.tool = tool
  a.stroke = 0
}

export function actuate(
  s: Session,
  i: number,
  value: number,
  measuredStroke?: number | null
) {
  const a = s.arms[i],
    f = s.fruit

  if (!Number.isFinite(value) || a.tool === 'empty') {
    return
  }

  const old = a.stroke

  a.stroke = Math.min(100, Math.max(0, value))
  if (!s.target) {
    return
  }

  if (a.tool === 'gripper') {
    if (
      !f.cut &&
      f.holder === i &&
      a.stroke < old &&
      f.bend &&
      Math.hypot(...f.bend.tip) > 1e-7
    ) {
      a.stroke = old

      return
    }

    const contact = local(s, i, f.position)
    const [x, y, z] = contact.map((v) => v / harvestToolScale)

    // The three finger inner radius at the fruit section contracts with stroke.
    const aperture = (stroke: number) =>
      0.054 + 0.014 + (x - 0.082) * Math.sin(fingerAngle(stroke) * rad)

    const centredContact =
      x > 0.17 &&
      x < 0.225 &&
      Math.hypot(y, z) < 0.012 &&
      aperture(old) * harvestToolScale > s.target.radius &&
      aperture(a.stroke) * harvestToolScale <= s.target.radius
    const contactReached =
      measuredStroke === undefined
        ? centredContact
        : measuredStroke !== null &&
          measuredStroke > old &&
          measuredStroke <= a.stroke

    if (!f.cut && f.holder === null && a.stroke > old && contactReached) {
      if (measuredStroke != null) {
        a.stroke = measuredStroke
        f.contactStroke = measuredStroke
      }

      f.gripOffset = contact
      f.supportPose = { ...a }
      f.holder = i
    }

    if (
      f.holder === i &&
      f.contactStroke !== null &&
      a.stroke >= f.contactStroke
    ) {
      a.stroke = f.contactStroke
    }

    if (f.holder === i && a.stroke > old && f.contactStroke === null) {
      const angle =
        Math.asin((s.target.radius / harvestToolScale - 0.068) / (x - 0.082)) /
        rad

      a.stroke = Math.min(a.stroke, Math.ceil((10 - angle) / 0.44))
    }

    if (
      f.holder === i &&
      a.stroke < old &&
      (f.contactStroke !== null
        ? a.stroke < f.contactStroke
        : aperture(a.stroke) * harvestToolScale > s.target.radius)
    ) {
      if (f.cut) {
        f.placed = inBasket(s, f.position)
        if (f.placed) {
          f.roll = basketRestRoll(s.target, f.position[0])
          f.position = basketContactPose(s.target, f.position, f.roll)
        } else {
          f.position[1] = s.target.halfHeight
        }
      }

      f.contactStroke = null
      f.supportPose = null
      f.holder = null
    }
  } else if (!f.cut && f.holder !== null && a.stroke > old) {
    const [x, y, z] = local(s, i, harvestCutPoint(s)).map(
      (v) => v / harvestToolScale
    )

    const edge = (stroke: number) =>
      0.001 - (x - 0.152) * Math.tan((15 * rad * stroke) / 100)

    if (
      x > 0.195 &&
      x < 0.338 &&
      Math.abs(z - 0.01) < 0.006 &&
      y >= -0.035 &&
      y <= edge(old) &&
      y >= edge(a.stroke)
    ) {
      f.cut = true
      updateHeldFruit(s)
    }
  }
}

export function* aimPoses(
  s: Session,
  i: number,
  tray = false,
  pad?: Point,
  approach?: {
    pitch: number
    tilt: number
    roll: number
    overShoulder?: boolean
    basketHeight?: number
  }
) {
  const a = s.arms[i]

  if (
    !s.target ||
    (tray && (!s.fruit.cut || s.fruit.holder !== i)) ||
    a.tool === 'empty' ||
    (s.fruit.holder === i && !s.fruit.cut)
  ) {
    return
  }

  let target = s.fruit.position

  if (tray) {
    target = [
      0,
      trayHeight + (approach?.basketHeight ?? 0.07),
      s.phase * stride - 0.12
    ]
  } else if (a.tool === 'shears') {
    target = harvestCutPoint(s)
  }

  const base = armBase(i),
    dx = target[0] - base[0],
    dz = target[2] - base[2] - s.phase * stride

  let contactPoint: Point = [gripX, 0, 0]

  if (tray) {
    contactPoint = s.fruit.gripOffset
  } else if (a.tool === 'shears') {
    contactPoint = [cutterX, -0.018 * harvestToolScale, 0.01 * harvestToolScale]
  }

  const rolls =
    a.tool === 'shears' ? [90, -90, 0, 180, 45, -45] : [0, 60, 30, 90]

  for (const roll of approach ? [approach.roll] : rolls) {
    const contact = rotateX(pad ?? contactPoint, roll * rad)
    const distance = Math.hypot(dx, dz)

    if (distance <= Math.abs(contact[2])) {
      return
    }

    const offset = Math.asin(contact[2] / distance)
    const yaw =
      (-Math.atan2(dz, dx) +
        (approach?.overShoulder ? Math.PI - offset : offset)) /
      rad
    const radial =
      Math.sqrt(distance ** 2 - contact[2] ** 2) *
      (approach?.overShoulder ? -1 : 1)

    const gripPitches = [
      55, 75, 35, 15, 0, -20, -40, -65, 95, -85, 110, -110, 45, 25, 65, -10,
      -30, -50, -75, 85
    ]
    const shearPitches = [
      -30, -50, -15, 0, -65, 20, -80, 40, 60, 80, 100, -100, 10, -40, -60
    ]
    const pitches = a.tool === 'gripper' ? gripPitches : shearPitches

    const options = tray ? [-75, -65, -50, -40] : pitches

    for (const pitch of approach ? [approach.pitch] : options) {
      for (const tilt of approach
        ? [approach.tilt]
        : [0, 45, -45, 80, -80, 100, -100]) {
        const forearmPitch = pitch - tilt
        const tip = sum(
          rotateZ([lengths[2], 0, 0], forearmPitch * rad),
          rotateZ(sum([socketOffset, 0, 0], contact), pitch * rad)
        )
        const x = radial - tip[0],
          y = target[1] - base[1] - tip[1]
        const c =
          (x * x + y * y - lengths[0] ** 2 - lengths[1] ** 2) /
          (2 * lengths[0] * lengths[1])

        if (Math.abs(c) > 1) {
          continue
        }

        for (const sign of [-1, 1]) {
          const elbow = sign * Math.acos(c),
            shoulder =
              (Math.atan2(y, x) -
                Math.atan2(
                  lengths[1] * Math.sin(elbow),
                  lengths[0] + lengths[1] * c
                )) /
              rad
          const candidate = {
            yaw: ((yaw + 540) % 360) - 180,
            shoulder,
            elbow: elbow / rad,
            forearm:
              ((forearmPitch - shoulder - elbow / rad + 540) % 360) - 180,
            tilt,
            wrist: roll
          }

          if (
            Object.entries(candidate).some(
              ([j, v]) => Math.abs(v) > armLimits[j as ArmJoint]
            )
          ) {
            continue
          }

          const proposed = structuredClone(s)

          Object.assign(proposed.arms[i], candidate)
          updateHeldFruit(proposed)
          yield proposed
        }
      }
    }
  }
}

export function aim(
  s: Session,
  i: number,
  tray = false,
  accept: (pose: Session) => boolean = () => true
) {
  for (const pose of aimPoses(s, i, tray)) {
    if (accept(pose)) {
      Object.assign(s.arms[i], pose.arms[i])
      updateHeldFruit(s)

      return true
    }
  }

  return false
}

/** Retract radially and lower the open hand while preserving its proposed support orientation. */
export function gripperEntry(
  goal: Session,
  i: number,
  inward: number,
  down: number
) {
  const arm = goal.arms[i]
  const first = arm.shoulder * rad
  const second = (arm.shoulder + arm.elbow) * rad
  const x =
    lengths[0] * Math.cos(first) + lengths[1] * Math.cos(second) - inward
  const y = lengths[0] * Math.sin(first) + lengths[1] * Math.sin(second) - down
  const cosine =
    (x * x + y * y - lengths[0] ** 2 - lengths[1] ** 2) /
    (2 * lengths[0] * lengths[1])

  if (Math.abs(cosine) > 1) {
    return
  }

  const elbow = Math.sign(arm.elbow) * Math.acos(cosine)
  const shoulder =
    (Math.atan2(y, x) -
      Math.atan2(
        lengths[1] * Math.sin(elbow),
        lengths[0] + lengths[1] * Math.cos(elbow)
      )) /
    rad
  const forearm =
    ((arm.shoulder + arm.elbow + arm.forearm - shoulder - elbow / rad + 540) %
      360) -
    180

  if (
    Math.abs(shoulder) > armLimits.shoulder ||
    Math.abs(elbow / rad) > armLimits.elbow ||
    Math.abs(forearm) > armLimits.forearm
  ) {
    return
  }

  const entry = structuredClone(goal)

  Object.assign(entry.arms[i], { shoulder, elbow: elbow / rad, forearm })

  return entry
}
