import { it, expect } from 'vitest'
import { initialSession } from '../../domain/harvester-session'
import { harvestOrder, selectNext, type Attempt } from '../harvest-selection'
import { HarvestInventory } from '../harvest-inventory'
import { createHarvestClearance } from '../harvester-clearance'
import { commissioned, complete, requireGeometry } from './harvest-greenhouse'
import { firstPath } from './harvest-corridors'

const greenhouse = commissioned()

it('Choose distinct eligible ripe sources deterministically without reselecting detached fruit', async () => {
  const scene = await greenhouse
  const { start, station, cycle, settled } = firstPath(scene)
  const order = harvestOrder(scene.candidates, start, 'forward')
  const ids = order.map((s) => s.selected.id)

  expect(ids.slice(0, 3)).toEqual(scene.sources.map((s) => s.selected.id))
  expect(
    harvestOrder(scene.candidates.slice().reverse(), start, 'forward').map(
      (s) => s.selected.id
    )
  ).toEqual(ids)
  expect(ids.length).toBe(new Set(ids).size)
  const run = new HarvestInventory()

  run.begin(station, start, cycle.landing)
  run.settle(settled)
  expect(run.preview(order[0], cycle.end)).toBeUndefined()
  expect(order.every((s) => s.selected.source.maturity === 'ripe')).toBe(true)
  expect(harvestOrder(scene.candidates, start, 'far').length).toBe(1)
})

it('Recover the same fruit first, then explain and defer an exhausted target before choosing another', async () => {
  const { site, rig, sources, at } = await greenhouse
  const live = initialSession(null)
  const obstacle = requireGeometry(
    createHarvestClearance(
      site,
      requireGeometry(at([25.41, 0, 17.06])),
      rig
    ).inspectPose(live, live, [0, 1, 2, 3])
  )
  const queue = sources.slice()
  const events: Attempt[] = []
  const search = selectNext(
    queue,
    live,
    new HarvestInventory(),
    function* (source) {
      yield { source, phase: 'retry', problem: obstacle }

      return source === sources[0]
        ? { problem: obstacle }
        : { route: source.selected.id }
    }
  )
  let result = search.next()

  while (!result.done) {
    events.push(result.value)
    result = search.next()
  }

  expect(events.map((e) => e.phase)).toEqual([
    'checking',
    'retry',
    'deferred',
    'checking',
    'retry'
  ])
  expect(events.slice(0, 3).every((e) => e.source === sources[0])).toBe(true)
  expect(events[2].problem?.collision?.contact.point).toHaveLength(3)
  expect('route' in result.value && result.value.route).toBe(
    sources[1].selected.id
  )
  expect(queue.map((s) => s.selected.id)).toEqual([sources[2].selected.id])
})

it('End no-ripe, all-blocked and incomplete searches without loops or stale motion', async () => {
  const { site, rig, sources, at } = await greenhouse
  const live = initialSession(null)
  const run = new HarvestInventory()
  const obstacle = requireGeometry(
    createHarvestClearance(
      site,
      requireGeometry(at([25.41, 0, 17.06])),
      rig
    ).inspectPose(live, live, [0, 1, 2, 3])
  )
  const queue = sources.slice()

  expect(
    complete(
      selectNext(queue, live, run, function* (source) {
        yield { source, phase: 'retry', problem: obstacle }

        return { problem: obstacle }
      })
    ).outcome
  ).toBe('obstructed')
  expect(queue).toHaveLength(0)
  expect(
    complete(
      selectNext(queue, live, run, () => {
        throw Error('Unexpected retry')
      })
    ).outcome
  ).toBe('insufficient')
  expect(
    complete(
      selectNext(sources.slice(), live, run, function* (source) {
        yield { source, phase: 'retry' }

        return { problem: { reason: 'path' } }
      })
    ).outcome
  ).toBe('unverified')
  run.cancel()
  expect(
    complete(
      selectNext(sources.slice(), live, run, () => {
        throw Error('Stale motion')
      })
    ).outcome
  ).toBe('unavailable')
})
