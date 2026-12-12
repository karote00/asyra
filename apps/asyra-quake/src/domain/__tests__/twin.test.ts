import { it, expect, vi } from 'vitest'
import { defaults, Clock, Twin } from '../model'
import { sampleIndex, createSignals } from '../response'
import { start, end, sites, damage, shift } from '../district'
import { linkAt, scenes } from '../communications'
import { nodes, planPath, closedRoads, walk, shelters } from '../routes'

it('advances from a monotonic anchor, supports pause and repeats from the exercise boundary', () => {
  const clock = new Clock()

  clock.set(start, 4, 200)
  expect(clock.read(1200)).toBe(-11)
  clock.set(7, 0, 1200)
  expect(clock.read(16000)).toBe(7)
  clock.set(end - 1, 2, 16000)
  expect(clock.read(16500)).toBe(start)
  expect(() => clock.set(0, -1, 0)).toThrow()
})
it('never shows an image from a future pass or equates telemetry delivery with camera recovery', () => {
  for (let t = start; t <= end; t++) {
    for (const terminal of [true, false]) {
      const n = linkAt(t, terminal)

      expect(n.scene.delivery).toBeLessThanOrEqual(t)
      expect(n.scene.capture).toBeLessThanOrEqual(n.scene.delivery)
      expect(n.received).toBeLessThanOrEqual(t)
      expect(n.queued).toBe(t - n.received)
      expect(n.ground).toBe(t < 5)
      if (!terminal) {
        expect(n.image).toBe(0)
      }
    }
  }

  expect(linkAt(5, true)).toMatchObject({
    received: 4,
    state: 'waiting',
    image: 0
  })
  expect(linkAt(12, true)).toMatchObject({
    received: 10,
    state: 'satellite',
    ground: false,
    image: 0
  })
  expect(linkAt(18, true)).toMatchObject({ inFlight: true, image: 0 })
  expect(linkAt(57, true)).toMatchObject({
    state: 'waiting',
    image: 1,
    deliveredStage: 1
  })
  expect(linkAt(63, true)).toMatchObject({
    state: 'satellite',
    image: 1,
    inFlight: true
  })
  expect(linkAt(67, true)).toMatchObject({ deliveredStage: 2, image: 2 })
  for (const [i, pass] of scenes.entries()) {
    expect(linkAt(pass.delivery, true).image).toBe(i)
    if (i) {
      expect(linkAt(pass.delivery - 1, true).image).toBe(i - 1)
    }
  }
})
it('shares the route and relay outputs across frames, refreshing only the affected owner', () => {
  const planner = vi.fn(planPath),
    link = vi.fn(linkAt),
    model = new Twin(planner, link),
    c = defaults()
  const a = model.sample(22, c)

  for (let k = 1; k < 100; k++) {
    const b = model.sample(22 + k / 100, c)

    expect(b.network).toBe(a.network)
    expect(b.paths).toBe(a.paths)
    expect(b.signals).toBe(a.signals)
  }

  expect(planner).toHaveBeenCalledTimes(1)
  expect(link).toHaveBeenCalledTimes(1)
  expect(model.sample(23, c).paths).toBe(a.paths)
  expect(link).toHaveBeenCalledTimes(2)
  model.sample(23, { ...c, terminal: false })
  expect(planner).toHaveBeenCalledTimes(1)
  expect(link).toHaveBeenCalledTimes(3)
  model.sample(23, { ...c, terminal: false, floor: 4 })
  expect(planner).toHaveBeenCalledTimes(2)
  const past = model.sample(-1, c)

  expect(past.paths).not.toBe(a.paths)
  expect(past.stage).toBe(0)
  expect(model.sample(22, c).paths).toEqual(a.paths)
  expect(() => model.sample(0, { ...c, site: 7 })).toThrow()
})
it('reuses the three household paths in the spatial view and distinguishes blocked roads from stairs', () => {
  const planner = vi.fn(planPath),
    model = new Twin(planner)
  const choice = { ...defaults(), destination: 'east' as const }
  const first = model.sample(-15, choice)
  const results = model.itinerary(choice)

  expect(results[0].distance).toBe(first.paths.route?.length)
  expect(results[1]).toMatchObject({ exit: -1, closed: false })
  for (const { time, distance } of results) {
    expect(model.sample(time, choice).paths.route?.length ?? 0).toBe(distance)
  }

  expect(model.sample(-15, choice).paths).toBe(first.paths)
  expect(planner).toHaveBeenCalledTimes(3)
  expect(model.itinerary({ ...choice, site: 1 })[1].closed).toBe(true)
  expect(planner).toHaveBeenCalledTimes(6)
  expect(
    model.itinerary({ ...choice, site: 1, retrofit: true })[1].closed
  ).toBe(false)
  expect(planner).toHaveBeenCalledTimes(8)
})

it('marks disconnected rooms and inaccessible destinations without offering a route', () => {
  const choice = defaults()

  expect(planPath({ ...choice, site: 1 }, 1, 'collapsed').route).toBeUndefined()
  expect(planPath({ ...choice, site: 1 }, 1, 'partial').blocked).toEqual([
    true,
    false
  ])
  expect(
    planPath({ ...choice, destination: 'east' }, 0, 'intact').route
  ).toBeDefined()
  expect(
    planPath({ ...choice, destination: 'east' }, 1, 'intact').route
  ).toBeUndefined()
  expect(planPath({ ...choice, floor: 4 }, 1, 'cracked').route?.exit).toBe(1)
  expect(planPath(choice, 1, 'cracked').route?.exit).toBe(0)
  for (const stage of [0, 1, 2]) {
    for (let from = 0; from < nodes.length; from++) {
      const path = walk(from, stage, 'auto')

      if (!path.length) {
        continue
      }

      expect(path[0]).toBe(from)
      expect(shelters).toContain(path.at(-1))
      for (const [k, i] of path.entries()) {
        if (!k) {
          continue
        }

        const j = path[k - 1],
          a = nodes[i],
          b = nodes[j]

        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBe(100)
        expect(
          closedRoads(stage).some(
            (e) => e.i === Math.min(i, j) && e.j === Math.max(i, j)
          )
        ).toBe(false)
      }
    }
  }
})
it('keeps counterfactual signal histories deterministic and distinct from scripted outcomes', () => {
  const signals = createSignals()

  expect(signals.length).toBe(sites.length)
  for (const pair of signals) {
    for (const sample of pair) {
      expect(sample.envelope[sampleIndex(-1)]).toBe(0)
      expect(sample.envelope[sampleIndex(5)]).toBeGreaterThan(0)
      expect(sample.envelope[sampleIndex(55)]).toBeGreaterThanOrEqual(
        sample.envelope[sampleIndex(5)]
      )
      expect(sample.series.every(Number.isFinite)).toBe(true)
    }

    expect(pair[0].series[sampleIndex(3)]).not.toBe(
      pair[1].series[sampleIndex(3)]
    )
  }

  expect(damage(1, false)[1]).toBe('collapsed')
  expect(damage(1, true)[1]).toBe('partial')
  expect(shift(-100, 20, 1)).toBeLessThan(0)
  expect(shift(70, 20, 1)).toBeGreaterThan(0)
  expect(shift(70, 20, 0)).toBe(0)
})
