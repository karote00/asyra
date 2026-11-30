import { it, expect } from 'vitest'
import {
  initialSession,
  aim,
  actuate,
  advance,
  poseArm,
  equip,
  toolPoint,
  fruitHome,
  inBasket,
  gait,
  stride
} from '../harvester-session'
it('requires a local closing stroke on a supported pedicel and carries only a separated fruit', () => {
  const s = initialSession()

  expect(aim(s, 1)).toBe(true)
  actuate(s, 1, 100)
  expect(s.fruit.cut).toBe(false)
  actuate(s, 0, 100)
  expect(s.fruit.holder).toBeNull()
  actuate(s, 0, 0)
  expect(aim(s, 0)).toBe(true)
  toolPoint(s, 0, [0.205, 0, 0]).forEach((v, k) =>
    expect(v).toBeCloseTo(fruitHome[k], 6)
  )
  actuate(s, 0, 100)
  expect(s.fruit.holder).toBe(0)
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
  const resting = [...s.fruit.position]

  advance(s, 0.75)
  expect(s.fruit.position[2]).toBeCloseTo(resting[2] + 0.75 * stride)
  expect(s.fruit.position.slice(0, 2)).toEqual(resting.slice(0, 2))
})
it('keeps stance feet stationary and lifts at most one swing foot', () => {
  const foot = (t: number, i: number) => {
    const l = gait(t, i),
      a = (l.hip * Math.PI) / 180,
      b = ((l.hip + l.knee) * Math.PI) / 180

    return [
      stride * t - 0.27 * (Math.sin(a) + Math.sin(b)),
      0.51 - 0.27 * (Math.cos(a) + Math.cos(b))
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

  const s = initialSession()

  advance(s, 1)
  expect(s.phase).toBe(1)
})
