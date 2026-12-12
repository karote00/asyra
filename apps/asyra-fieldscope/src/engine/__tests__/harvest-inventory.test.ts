import { it, expect } from 'vitest'
import { initialSession } from '../../domain/harvester-session'
import { initialLayer, landingOptions } from '../../domain/harvest-basket'
import { HarvestInventory } from '../harvest-inventory'
import {
  createHarvestClearance,
  interpolateHarvestPose
} from '../harvester-clearance'
import { separateHarvestFruit } from '../harvester-field'
import { commissioned } from './harvest-greenhouse'
import { firstPath } from './harvest-corridors'

const siteData = commissioned()

it('Keep one disposition per source through switching, cancellation and repeated completion events', async () => {
  const scene = await siteData
  const { station, cycle, cut, settled } = firstPath(scene)
  const run = new HarvestInventory()
  const live = initialSession(null)

  expect(run.begin(station, live, cycle.landing)).toBeDefined()
  expect(run.preview(scene.sources[1], cut)).toBeUndefined()
  expect(run.settle(settled)).toBe(true)
  expect(run.settle(settled)).toBe(false)
  expect(run.preview(station, cycle.end)).toBeUndefined()
  expect(run.preview(scene.sources[1], cycle.end)?.arms).toBe(cycle.end.arms)
  run.cancel()
  expect(run.preview(scene.sources[1], cycle.end)).toBeUndefined()
  expect(run.harvested).toEqual([station.selected])
  expect(run.count).toBe(1)
})
it('Count only stable released fruit and exclude held, dropped or unaccounted fruit', async () => {
  const { station, cycle, start, held, cut, load, settled } = firstPath(
    await siteData
  )
  const run = new HarvestInventory()

  run.begin(station, start, cycle.landing)
  const dropped = structuredClone(settled)

  dropped.fruit.position[1] = 0
  for (const invalid of [
    start,
    held,
    cut,
    load,
    interpolateHarvestPose(load, settled, 0.7),
    dropped
  ]) {
    expect(run.settle(invalid)).toBe(false)
    expect(run.count).toBe(0)
  }

  expect(run.settle(settled)).toBe(true)
  expect(run.count).toBe(1)
})
it('Keep prior deposits visible, non-intersecting and present in clearance queries', async () => {
  const scene = await siteData
  const { station, cycle, start, load, settled } = firstPath(scene)
  const run = new HarvestInventory()

  run.begin(station, start, cycle.landing)
  run.settle(settled)
  const next = scene.sources[1]
  const baseline = separateHarvestFruit(scene.site, next)
  const current = separateHarvestFruit(scene.site, next, run.harvested)

  const indices = (meshes: typeof baseline.meshes) =>
    meshes.reduce(
      (total, { descriptor: d }) =>
        total +
        (d.shape.kind === 'triangles'
          ? d.shape.indices.length * (d.instances?.length ?? 1)
          : 0),
      0
    )

  const { moving } = separateHarvestFruit(scene.site, station)
  let carried = 0

  moving.traverse((o) => {
    if ('geometry' in o) {
      carried += (o.geometry as { index: { count: number } }).index.count
    }
  })
  expect(carried).toBeGreaterThan(0)
  expect(indices(baseline.meshes) - indices(current.meshes)).toBe(carried)
  expect(current.meshes.some((m) => m.id.includes('-harvested-'))).toBe(true)
  const guard = createHarvestClearance(
    scene.site,
    next,
    scene.rig,
    run.items,
    run.harvested
  )
  const conflict = structuredClone(load)

  conflict.fruit.position = settled.fruit.position
  expect(guard.inspectPose(load, conflict, [0])?.reason).toBe('basket')
  expect(
    landingOptions(next.target, run.items).every(
      (p) =>
        Math.abs(p[2] + 0.12) > 0.038 ||
        Math.abs(p[0] - settled.fruit.position[0]) > 0.1
    )
  ).toBe(true)
})
it('Refuse a cut without space and retain the held load if occupancy changes', async () => {
  const scene = await siteData
  const { station, cycle, start, cut } = firstPath(scene)
  const full = initialLayer('full', station.target)
  const almost = initialLayer('nearFull', station.target)

  expect(landingOptions(station.target, almost)).toHaveLength(1)
  expect(landingOptions(station.target, full)).toHaveLength(0)
  expect(
    new HarvestInventory(full).begin(station, start, cycle.landing)
  ).toBeUndefined()
  const run = new HarvestInventory(almost)

  expect(run.begin(station, start, cycle.landing)).toBeDefined()
  expect(run.permits(cut)).toBe(true)
  expect(run.permits(cut, full)).toBe(false)
  run.cancel()
  expect(cut.fruit.holder).toBe(0)
  expect(run.current).toBe(station)
  expect(run.settle(cycle.end)).toBe(false)
  expect(run.items).toHaveLength(20)
})
