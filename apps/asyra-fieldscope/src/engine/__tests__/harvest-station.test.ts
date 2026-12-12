import { it, expect } from 'vitest'
import { Group } from 'three'
import { initialSession } from '../../domain/harvester-session'
import { trayHeight, type BasketItem } from '../../domain/harvest-basket'
import type { SceneFruit } from '@asyra/fieldscope/site-geometry'
import { createHarvestClearance } from '../harvester-clearance'
import { corridors } from '../harvest-corridors'
import { proposeCycle } from '../harvest-cycle'
import { mountedStation, searchLimit } from '../harvest-station'
import { commissioned, requireGeometry } from './harvest-greenhouse'

const greenhouse = commissioned()

it('Admit the in-bay four-leg, four-arm assembly with mounted tools and reject incompatible research layouts', async () => {
  const { station, rig, at } = await greenhouse

  expect(station.bay).toBe(3)
  expect(at([25.43, 0, 0.2])).toBeUndefined()
  expect(at([26.25, 0, 17.02])).toBeUndefined()
  const start = initialSession(null)

  rig.update(start)
  expect(mountedStation(station, rig.machine, start)).toBe(true)
  const incompatible = rig.machine.clone(true)

  for (const i of [4, 5]) {
    const leg = new Group()

    leg.name = 'leg-' + i
    incompatible.add(leg)
  }

  expect(mountedStation(station, incompatible, start)).toBe(false)
  incompatible.traverse((o) => {
    if (o.name.startsWith('leg-')) {
      o.name = 'wheel'
    }
  })
  expect(mountedStation(station, incompatible, start)).toBe(false)
  const bare = rig.machine.clone(true)

  requireGeometry(bare.getObjectByName('Gripper')).removeFromParent()
  expect(mountedStation(station, bare, start)).toBe(false)
})

it('Distinguish actual obstruction, insufficient candidates and bounded search exhaustion', async () => {
  const { site, rig, at } = await greenhouse
  const rejected = requireGeometry(at([25.41, 0, 17.06]))
  const guard = createHarvestClearance(site, rejected, rig)
  const start = initialSession(rejected.target)
  const hit = guard.inspectPose(start, start, [0, 1, 2, 3])

  expect(hit?.collision?.arm).toBe(2)
  expect(hit?.collision?.contact.part).toContain('Shoulder')
  expect(searchLimit(1, 1, 1, Number(!!hit))).toBe('obstructed')
  expect(searchLimit(2, 3, 2, 0)).toBe('insufficient')
  expect(searchLimit(3, 3, 2, 2)).toBe('unverified')
})

it('Witness three complete paths from one legal stance with consecutive terminal poses and prior deposits', async () => {
  const { site, rig, sources } = await greenhouse
  const picked: SceneFruit[] = []
  const items: BasketItem[] = []
  let live = initialSession(null)

  for (const [i, station] of sources.entries()) {
    expect(station.origin).toEqual([25.43, 0, 17.02])
    expect(station.selected.source.maturity).toBe('ripe')
    const guard = createHarvestClearance(site, station, rig, items, picked)
    const state = {
      ...live,
      fruit: initialSession(station.target).fruit,
      target: station.target
    }

    expect(guard.inspectPose(state, state, [0, 1, 2, 3])).toBeNull()
    const cycle = requireGeometry(
      proposeCycle(
        state,
        guard,
        corridors[i],
        [0, trayHeight + 0.107, -0.12 + i * 0.08],
        items
      )
    )

    expect(cycle).toBeDefined()
    let prev: typeof live = state

    for (const stage of cycle.stages) {
      for (const next of stage.path) {
        expect(
          guard.check(prev, next),
          station.selected.id + ' ' + stage.stage
        ).toBeNull()
        expect(next.legs).toEqual(live.legs)
        expect(next.phase).toBe(0)
        prev = next
      }
    }

    live = cycle.end
    expect(live.fruit.placed).toBe(true)
    expect(cycle.landing.item.center).toEqual(live.fruit.position)
    picked.push(station.selected)
    items.push(cycle.landing.item)
  }

  expect(new Set(picked.map((f) => f.id)).size).toBe(3)
  expect(items.map((item) => Math.round(item.center[2] * 1000))).toEqual([
    -120, -40, 40
  ])
})
