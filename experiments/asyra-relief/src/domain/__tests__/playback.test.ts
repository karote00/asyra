import { describe, expect, it, vi } from 'vitest'
import { exercises, origin, point } from '../exercises'
import { Playback, Simulation, location, pose } from '../simulation'
import { viewport, zoomAt } from '../viewport'

describe('one exercise clock', () => {
  it('keeps the live edge running during a pause and catches up without overshooting', () => {
    const clock = new Playback(100)

    expect(clock.sample(1100)).toMatchObject({ time: origin + 1, live: true })
    clock.seek(origin - 4, 1100, 0)
    expect(clock.sample(2100)).toEqual({
      time: origin - 4,
      edge: origin + 2,
      live: false,
      rate: 0
    })
    clock.seek(origin - 4, 2100, 4)
    expect(clock.sample(3100).time).toBe(origin)
    expect(clock.sample(4100)).toMatchObject({
      time: origin + 4,
      live: true,
      rate: 1
    })
    expect(clock.sample(5500).time).toBeCloseTo(origin + 5.4)
    clock.seek(-20, 5700)
    expect(clock.sample(5800).time).toBe(0)
    expect(() => clock.seek(Infinity, 5900)).toThrow()
    expect(() => clock.seek(200, 5900, 7)).toThrow()
    expect(clock.sample(6000).time).toBe(0)
  })

  it.each(Object.values(exercises))(
    'evaluates each aircraft once per changed time in $title',
    (exercise) => {
      const evaluate = vi.fn(pose)
      const data = new Simulation(exercise, evaluate)
      const clock = new Playback(0)
      const first = data.sample(clock.sample(0), 0)
      const changed = data.sample(clock.sample(0), 1)

      expect(changed.focus).toBe(first.poses[1])
      expect(evaluate).toHaveBeenCalledTimes(3)
      const second = data.sample(clock.sample(1000), 1)

      expect(second.focus).not.toEqual(first.poses[1])
      expect(evaluate).toHaveBeenCalledTimes(6)
      clock.seek(origin, 1000)
      const replay = data.sample(clock.sample(4000), 0)

      expect(replay.poses).toEqual(first.poses)
      expect(evaluate).toHaveBeenCalledTimes(9)
      expect(data.sample(clock.sample(9000), 2).poses).toBe(replay.poses)
      expect(evaluate).toHaveBeenCalledTimes(9)
      exercise.aircraft.forEach((unit, i) => {
        const last = location(unit, unit.period)

        expect(last.x).toBeCloseTo(data.trails[i][0].x)
        expect(last.y).toBeCloseTo(data.trails[i][0].y)
      })
    }
  )
})

it('keeps a map anchor fixed under zoom and bounds the viewport on resize', () => {
  const size = { width: 800, height: 600 }
  const view = viewport(size)
  const cursor = point(320, 240)
  const start = view.invert(cursor)
  const zoom = zoomAt(view, 2, cursor)

  expect(zoom.project(start)).toEqual(cursor)
  expect(zoom.invert(cursor)).toEqual(start)
  const edge = viewport(size, point(9999, -12), 99)

  expect(edge.zoom).toBe(6)
  expect(edge.invert(point(800, 0))).toMatchObject({
    x: expect.closeTo(1000),
    y: 0
  })
  expect(zoomAt(zoom, 0.1, cursor).target).toEqual(view.target)
})

it('avoids report and aircraft collisions without moving the simulated positions', async () => {
  const { exclusions, labels } = await import('../map-labels')
  const view = viewport({ width: 390, height: 440 })
  const dots = [point(120, 210), point(265, 212), point(-10, 106)]
  const collisions = exclusions(view, [view.invert(point(188, 209))])
  const placed = labels(view, dots, collisions, 0)

  expect(placed[2]).toBeUndefined()
  for (const i of [0, 1]) {
    const label = placed[i]

    expect(label).toBeDefined()
    if (label) {
      const coversPin =
        label.x < 209 &&
        label.x + 82 > 167 &&
        label.y < 230 &&
        label.y + 26 > 188

      expect(coversPin).toBe(false)
    }
  }

  expect(dots[0]).toEqual(point(120, 210))
})
