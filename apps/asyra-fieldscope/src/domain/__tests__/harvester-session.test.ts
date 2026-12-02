import { it, expect } from 'vitest'
import {
  initialSession,
  shinLength,
  thighLength,
  trayHeight,
  gripX,
  aim,
  aimPoses,
  actuate,
  advance,
  poseArm,
  equip,
  toolPoint,
  inBasket,
  gait,
  type Point,
  stride
} from '../harvester-session'
const fruitHome: Point = [1.2, 0.9, 0]
const target = {
  center: fruitHome,
  radius: 0.013,
  halfHeight: 0.02,
  cutSite: [1.2, 0.93, 0] as Point
}

it('requires a local closing stroke on a supported pedicel and carries only a separated fruit', () => {
  const s = initialSession(target)

  expect(aim(s, 1)).toBe(true)
  actuate(s, 1, 100)
  expect(s.fruit.cut).toBe(false)
  actuate(s, 0, 100)
  expect(s.fruit.holder).toBeNull()
  actuate(s, 0, 0)
  expect(aim(s, 0)).toBe(true)
  toolPoint(s, 0, [gripX, 0, 0]).forEach((v, k) =>
    expect(v).toBeCloseTo(fruitHome[k], 6)
  )
  actuate(s, 0, 100)
  expect(s.fruit.holder).toBe(0)
  expect(s.arms[0].stroke).toBeLessThan(100)
  equip(s, 0, 'empty')
  expect(s.arms[0].tool).toBe('gripper')
  actuate(s, 1, 0)
  poseArm(s, 1, 'yaw', 85)
  actuate(s, 1, 100)
  expect(s.fruit.cut).toBe(false)
  expect(aim(s, 1)).toBe(true)
  actuate(s, 1, 0)
  actuate(s, 1, 100)
  expect(s.fruit.cut).toBe(true)
  expect(aim(s, 0, true)).toBe(true)
  expect(inBasket(s, s.fruit.position)).toBe(true)
  actuate(s, 0, 0)
  expect(s.fruit.placed).toBe(true)
  expect(s.fruit.position[1]).toBeCloseTo(trayHeight + target.radius, 8)
  expect(Math.abs(s.fruit.roll)).toBeCloseTo(Math.PI / 2)
  const resting = [...s.fruit.position]

  advance(s, 0.75, { min: -1, max: 1 })
  expect(s.fruit.position[2]).toBeCloseTo(resting[2] + 0.75 * stride)
  expect(s.fruit.position.slice(0, 2)).toEqual(resting.slice(0, 2))
})
it('keeps stance feet stationary and lifts at most one swing foot', () => {
  const foot = (t: number, i: number) => {
    const l = gait(t, i),
      a = (l.hip * Math.PI) / 180,
      b = ((l.hip + l.knee) * Math.PI) / 180

    return [
      stride * t - thighLength * Math.sin(a) - shinLength * Math.sin(b),
      0.51 - thighLength * Math.cos(a) - shinLength * Math.cos(b)
    ]
  }

  for (let n = 0; n < 100; n++) {
    const t = n / 100
    let stance = 0

    for (let i = 0; i < 4; i++) {
      const [z, y] = foot(t, i)

      if (
        Math.abs(y - 0.047) < 1e-7 &&
        Math.abs(foot(t + 0.001, i)[1] - 0.047) < 1e-7
      ) {
        expect(foot(t + 0.001, i)[0]).toBeCloseTo(z, 6)
        stance++
      }
    }

    expect(stance).toBeGreaterThanOrEqual(3)
  }

  const s = initialSession(target)

  advance(s, 1, { min: -1, max: 1 })
  expect(s.phase).toBe(1)
})

it('stops the gait and the carried tray payload at either end of the soil lane', () => {
  const s = initialSession(target)

  s.fruit.placed = true
  const startZ = s.fruit.position[2]
  const travel = { min: -0.8, max: 1.2 }

  for (const [delta, bound] of [
    [200, travel.max],
    [-200, travel.min]
  ]) {
    advance(s, delta, travel)
    expect(s.phase * stride).toBeCloseTo(bound)
    expect(s.fruit.position[2]).toBeCloseTo(startZ + bound)
  }
})

it('keeps the travelling arms inside the planted lane and carries over the tray from above', () => {
  const s = initialSession(target)

  for (const i of s.arms.keys()) {
    expect(Math.abs(toolPoint(s, i, [0.15, 0, 0])[0])).toBeLessThan(0.48)
  }

  expect(aim(s, 0, true)).toBe(false)
  expect(aim(s, 0)).toBe(true)
  actuate(s, 0, 100)
  expect(aim(s, 1)).toBe(true)
  actuate(s, 1, 100)
  expect(aim(s, 0, true)).toBe(true)
  expect(toolPoint(s, 0, [0, 0, 0])[1]).toBeGreaterThan(
    s.fruit.position[1] + 0.05
  )
  actuate(s, 0, 0)
  expect(s.arms[0].tool).toBe('gripper')
  expect(s.fruit.holder).toBeNull()
})

it('keeps an off-centre tomato at the captured point through severing and wrist motion', () => {
  const offset: Point = [gripX + 0.005, 0, -0.003]
  const pose = aimPoses(initialSession(target), 0, false, offset).next().value

  if (!pose) {
    throw new Error('Missing support pose')
  }

  actuate(pose, 0, 100)
  expect(pose.fruit.holder).toBe(0)
  const attached = [...pose.fruit.position]

  expect(aim(pose, 1)).toBe(true)
  actuate(pose, 1, 100)
  expect(pose.fruit.cut).toBe(true)
  pose.fruit.position.forEach((value, axis) =>
    expect(value).toBeCloseTo(attached[axis], 9)
  )

  poseArm(pose, 0, 'wrist', 34)
  toolPoint(pose, 0, offset).forEach((value, axis) =>
    expect(pose.fruit.position[axis]).toBeCloseTo(value, 9)
  )
})

it('bends only a supported pedicel and preserves its two source lengths up to the displaced cut ring', async () => {
  const { bendSupportedFruit, harvestCutPoint } =
    await import('../harvester-session')
  const source = {
    ...target,
    pedicel: {
      root: [1.17, 0.95, 0] as Point,
      joint: [1.2, 0.95, 0] as Point
    }
  }
  const s = initialSession(source)

  expect(bendSupportedFruit(s, 0, 0.005)).toBe(false)
  expect(aim(s, 0)).toBe(true)
  actuate(s, 0, 100)
  expect(s.fruit.holder).toBe(0)
  expect(bendSupportedFruit(s, 0, 0.005)).toBe(true)
  const bend = s.fruit.bend

  if (!bend) {
    throw new Error('Missing loaded pedicel bend')
  }

  const dist = (a: Point, b: Point) => Math.hypot(...a.map((v, i) => v - b[i]))

  const joint = source.pedicel.joint.map((v, i) => v + bend.joint[i]) as Point
  const point = harvestCutPoint(s)

  expect(dist(source.pedicel.root, joint)).toBeCloseTo(0.03, 8)
  expect(dist(joint, point)).toBeCloseTo(0.02, 8)
  expect(dist(point, source.cutSite)).toBeCloseTo(0.005, 8)
  expect(
    dist(s.fruit.position, toolPoint(s, 0, s.fruit.gripOffset))
  ).toBeLessThan(1e-8)
  // A short closing stroke distinguishes the moved cut ring from its unloaded location.
  const narrowPass = Array.from(
    aimPoses(s, 1, false, [0.16, -0.0003, 0.0052])
  ).some((aligned) => {
    const unloaded = structuredClone(aligned)

    unloaded.fruit.bend = null
    actuate(unloaded, 1, 7)
    actuate(aligned, 1, 7)

    return aligned.fruit.cut && !unloaded.fruit.cut
  })

  expect(narrowPass).toBe(true)
  const before = structuredClone(s)

  expect(bendSupportedFruit(s, 0, 0.04)).toBe(false)
  actuate(s, 0, 0)
  expect(s).toEqual(before)
  expect(bendSupportedFruit(s, 0, 0)).toBe(true)
  expect(dist(s.fruit.position, source.center)).toBeLessThan(1e-8)
  actuate(s, 0, 0)
  expect(s.fruit.holder).toBeNull()
})
