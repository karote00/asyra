import { it, expect, vi } from 'vitest'
import { continuousHarvest } from '../../runtime/continuous-harvest'
import { initialSession } from '../../domain/harvester-session'
import { initialLayer, landingOptions } from '../../domain/harvest-basket'
import { HarvestInventory } from '../harvest-inventory'
import { attemptRoute, transitionAllowed } from '../harvest-motion'
import { firstPath } from './harvest-corridors'
import { commissioned, requireGeometry } from './harvest-greenhouse'
import { search } from './harvest-connections'
import { targetPose, screen } from './harvest-geometry'
import { createHarvestClearance } from '../harvester-clearance'
import { prepareCycle, proposeCycle } from '../harvest-cycle'
import { corridors } from '../harvest-corridors'

const greenhouse = commissioned()

it('Start each pick at the live pose with attached tools and no forced return between picks', async () => {
  const { site, rig, sources } = await greenhouse
  const inventory = new HarvestInventory()
  let live = initialSession(null)

  for (const [index, source] of sources.entries()) {
    const before = requireGeometry(inventory.preview(source, live))

    expect(before.arms).toBe(live.arms)
    if (index) {
      expect(before.arms[0]).not.toEqual(initialSession(null).arms[0])
    }

    const guard = createHarvestClearance(
      site,
      source,
      rig,
      inventory.items,
      inventory.harvested
    )
    const cycle = requireGeometry(
      proposeCycle(
        before,
        guard,
        corridors[index],
        landingOptions(source.target, inventory.items)[0],
        inventory.items
      )
    )

    inventory.begin(source, live, cycle.landing)
    for (const next of cycle.stages.flatMap((s) => s.path)) {
      expect(next.arms.map((a) => a.tool)).toEqual([
        'gripper',
        'shears',
        'gripper',
        'shears'
      ])
      expect(next.arms.slice(2)).toEqual(before.arms.slice(2))
      expect(next.legs).toEqual(before.legs)
    }

    expect(inventory.settle(cycle.end)).toBe(true)
    live = cycle.end
  }

  expect(inventory.count).toBe(3)
})
it('Check all mounted parts, planting and occupied basket throughout motion and recheck changed neighbours', async () => {
  const scene = await greenhouse
  const { site, rig } = scene
  const { station, start, guard, cycle } = firstPath(scene)
  const goal = requireGeometry(targetPose(start, 0, 80, 40, 0))

  expect(screen(guard, goal)).toBeNull()
  const deliver = requireGeometry(prepareCycle(start, guard, corridors[0], []))

  expect(deliver([0.3, 0.89, 0])).toBeUndefined()
  const central = requireGeometry(deliver([0, 0.89, -0.12]))
  const alternate = requireGeometry(deliver([0, 0.89, 0.04]))

  expect(central.stages[2].path[0]).toBe(alternate.stages[2].path[0])
  expect(central.landing.item.center[2]).not.toBe(
    alternate.landing.item.center[2]
  )
  const waypoint = cycle.stages[0].path[0]

  expect(
    search({ guard, start }, 0, start, waypoint, 17, 1)?.at(-1)
  ).toBeDefined()
  const neighbour = structuredClone(start)

  neighbour.arms[2] = {
    ...neighbour.arms[2],
    yaw: 0,
    shoulder: 0,
    elbow: 0,
    forearm: 0
  }
  expect(guard.inspectPose(start, neighbour, [0, 1, 2, 3])).toBeTruthy()
  const inventory = new HarvestInventory(
    initialLayer('nearFull', station.target)
  )
  const generator = attemptRoute(
    site,
    rig,
    inventory,
    station,
    start,
    landingOptions(station.target, inventory.items)
  )
  let witness = false
  let step = generator.next()

  while (!step.done) {
    if (
      step.value.phase === 'retry' &&
      step.value.problem?.collision?.contact.part === 'Wrist_roll'
    ) {
      witness = true
    }

    step = generator.next()
  }

  expect(witness).toBe(true)
  expect('route' in step.value && step.value.route.end.fruit.placed).toBe(true)
})
it('Require support before cutting and preserve the current load on an obstructed transfer', async () => {
  const scene = await greenhouse
  const { station, start, cycle, held, cut, load, settled } = firstPath(scene)
  const run = new HarvestInventory()

  run.begin(station, start, cycle.landing)
  expect(transitionAllowed(run, start, cut)).toBe(false)
  expect(transitionAllowed(run, held, cut)).toBe(true)
  const blocked = initialLayer('full', station.target)

  expect(transitionAllowed(run, held, cut, blocked)).toBe(false)
  expect(transitionAllowed(run, load, settled, blocked)).toBe(false)
  const displaced = structuredClone(load)

  displaced.fruit.position[0] += 0.01
  expect(transitionAllowed(run, displaced, settled)).toBe(false)
  expect(transitionAllowed(run, load, settled)).toBe(true)
  expect(run.preview(scene.sources[1], load)).toBeUndefined()
  expect(load.fruit.holder).toBe(0)
  expect(run.count).toBe(0)
})

it('Advance every checked waypoint on a slow display without skipping support, cutting or settlement', async () => {
  const { site, rig, candidates, sources } = await greenhouse
  let live = initialSession(sources[0].target)
  let nextFrame: FrameRequestCallback | undefined
  let time = 1

  const frame = (interval: number) => {
    const run = requireGeometry(nextFrame)

    nextFrame = undefined
    time += interval
    run(time)
  }

  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    nextFrame = cb

    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    nextFrame = undefined
  })
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => time)

  try {
    const run = continuousHarvest(
      {
        site,
        rig,
        candidates,

        getSession: () => live,

        isCurrent: () => true,

        switchSource: (_, session) => {
          live = session
        },

        update: (session) => {
          live = session
          rig.update(live)
        },

        contact: vi.fn()
      },
      { load: 'empty', zone: 'far' }
    )
    const permits = vi.spyOn(run.inventory, 'permits')

    run.start()
    frame(1)
    expect(run.get().last?.phase).toBe('retry')
    frame(9000)
    expect(run.get().phase).toBe('stageBlade')
    frame(0)
    permits.mockClear()
    frame(2100)
    expect(run.get().phase).toBe('support')
    expect(permits).toHaveBeenCalledTimes(3)
    expect(live.fruit.cut).toBe(false)
    frame(2100)
    expect(run.get().phase).toBe('sever')
    expect(live.fruit.holder).toBe(0)
    frame(6000)
    expect(run.get().phase).toBe('withdrawBlade')
    expect(live.fruit.cut).toBe(true)
    run.pause()
    expect(nextFrame).toBeUndefined()
    run.resume()
    frame(60000)
    expect(run.get().phase).toBe('withdrawBlade')
    expect(live.fruit.holder).toBe(0)
    frame(0)
    frame(6000)
    expect(run.get().phase).toBe('carry')
    frame(9000)
    expect(run.get().phase).toBe('deposit')
    expect(run.inventory.count).toBe(0)
    frame(2100)
    expect(run.inventory.count).toBe(1)
    expect(live.fruit.placed).toBe(true)
    expect(run.get().phase).toBe('deposit')
    frame(2100)
    expect(run.get().phase).toBe('checking')
    frame(1000)
    expect(run.get().phase).toBe('insufficient')
    expect(run.inventory.count).toBe(1)
  } finally {
    clock.mockRestore()
    vi.unstubAllGlobals()
  }
})
