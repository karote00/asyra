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
import { basketLanding, type BasketItem } from '../domain/harvest-basket'
import type { HarvestCorridor, JointAngles } from './harvest-corridors'
import {
  harvestStages,
  type HarvestMotion,
  type HarvestStage
} from './harvester-rehearsal'
import type { createHarvestClearance } from './harvester-clearance'

type Guard = ReturnType<typeof createHarvestClearance>

const scale = (v: Point) => v.map((x) => x * harvestToolScale) as Point

function offset(pose: Session, i: number, length: number, degrees: number) {
  const theta = (degrees * Math.PI) / 180

  return gripperEntry(
    pose,
    i,
    length * Math.cos(theta),
    length * Math.sin(theta)
  )?.arms[i]
}

function joints([yaw, shoulder, elbow, forearm, tilt, wrist]: JointAngles) {
  return { yaw, shoulder, elbow, forearm, tilt, wrist }
}

type JointPosition = Omit<Arm, 'stroke' | 'tool'>

/** Construct a proposal only. Every edge still requires mounted swept clearance. */
export function proposeCycle(
  start: Session,
  guard: Guard,
  recipe: HarvestCorridor,
  release: Point,
  contents: readonly BasketItem[]
) {
  return prepareCycle(start, guard, recipe, contents)?.(release)
}

/** Support, cut and extraction depend on the target and mounted tools, not a tray slot. */
export function prepareCycle(
  start: Session,
  guard: Guard,
  recipe: HarvestCorridor,
  contents: readonly BasketItem[]
) {
  const { target } = start

  if (
    !target?.pedicel ||
    start.fruit.cut ||
    start.fruit.holder !== null ||
    start.arms[0].tool !== 'gripper' ||
    start.arms[1].tool !== 'shears' ||
    start.arms[0].stroke ||
    start.arms[1].stroke
  ) {
    return
  }

  const hand = Array.from(
    aimPoses(start, 0, false, scale([0.24, -0.002, 0]), recipe.grip)
  ).find((s) => s.arms[0].elbow < 0)
  const blade = Array.from(
    aimPoses(start, 1, false, scale([0.333, -0.005, 0.01]), recipe.blade)
  ).find((s) => s.arms[1].elbow < 0)

  if (!hand || !blade) {
    return
  }

  const handEntry = offset(hand, 0, 0.105, recipe.handAngle)
  const bladeEntry = offset(blade, 1, recipe.bladeDistance, recipe.bladeAngle)

  if (!handEntry || !bladeEntry) {
    return
  }

  const stages: HarvestMotion[] = harvestStages.map((stage) => ({
    stage,
    path: []
  }))
  let state = start

  function add(stage: HarvestStage, pose: Session) {
    stages[harvestStages.indexOf(stage)].path.push(pose)
    state = pose
  }

  function move(stage: HarvestStage, i: number, position: JointPosition) {
    const next = structuredClone(state)
    const { tool, stroke } = next.arms[i]

    next.arms[i] = { ...position, tool, stroke }
    updateHeldFruit(next)
    add(stage, next)
  }

  const enter = [hand.arms[0], handEntry, ...recipe.hand.map(joints)]
  const leave = [handEntry, ...(recipe.carry ?? recipe.hand).map(joints)]
  const steel = [
    blade.arms[1],
    ...(recipe.bladeDistance ? [bladeEntry] : []),
    ...recipe.shears.map(joints)
  ]
  const handBoundary = recipe.handoff?.hand ?? 0
  const bladeBoundary = recipe.handoff?.blade ?? steel.length

  for (const pose of enter.slice(handBoundary).reverse()) {
    move('stageBlade', 0, pose)
  }

  for (const pose of steel.slice(bladeBoundary).reverse()) {
    move('stageBlade', 1, pose)
  }

  for (const pose of enter.slice(0, handBoundary).reverse()) {
    move('support', 0, pose)
  }

  add('support', guard.toolStroke(state, 0, 100))
  if (state.fruit.holder !== 0) {
    return
  }

  for (const pose of steel.slice(0, bladeBoundary).reverse()) {
    move('sever', 1, pose)
  }

  add('sever', guard.toolStroke(state, 1, 16))
  if (!state.fruit.cut) {
    return
  }

  add('withdrawBlade', guard.toolStroke(state, 1, 0))
  for (const pose of steel.slice(1, bladeBoundary + 1)) {
    move('withdrawBlade', 1, pose)
  }

  for (const pose of leave.slice(0, handBoundary)) {
    move('carry', 0, pose)
  }

  for (const pose of steel.slice(bladeBoundary + 1)) {
    move('carry', 1, pose)
  }

  move('carry', 1, initialSession(null).arms[1])
  for (const pose of leave.slice(handBoundary)) {
    move('carry', 0, pose)
  }

  const standby = joints([86, 76, -144, 104, 0, 0])

  move('carry', 0, standby)

  return (release: Point) => {
    const tray = Array.from(
      aimPoses(state, 0, true, undefined, {
        pitch: -50,
        tilt: 45,
        roll: 90,
        overShoulder: true,
        release
      })
    ).find((s) => s.arms[0].elbow > 0)

    if (!tray) {
      return
    }

    const landing = basketLanding(target, tray.fruit.position, contents)

    if (!landing) {
      return
    }

    const settled = guard.toolStroke(tray, 0, 0)

    if (!settled.fruit.placed || settled.fruit.holder !== null) {
      return
    }

    const end = structuredClone(settled)

    Object.assign(end.arms[0], standby)
    const result = stages.map(({ stage, path }) => ({
      stage,
      path: path.slice()
    }))

    result[harvestStages.indexOf('carry')].path.push(tray)
    result[harvestStages.indexOf('deposit')].path.push(settled, end)

    return { stages: result, landing, end }
  }
}
