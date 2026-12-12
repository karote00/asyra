import { initialSession } from '../../domain/harvester-session'
import { trayHeight, type BasketItem } from '../../domain/harvest-basket'
import { createHarvestClearance } from '../harvester-clearance'
import { proposeCycle } from '../harvest-cycle'
import { corridors } from '../harvest-corridors'
import { type commissioned, requireGeometry } from './harvest-greenhouse'

export function firstPath(
  { site, rig, sources }: Awaited<ReturnType<typeof commissioned>>,
  items: readonly BasketItem[] = []
) {
  const station = sources[0]
  const guard = createHarvestClearance(site, station, rig, items)
  const start = initialSession(station.target)
  const cycle = requireGeometry(
    proposeCycle(
      start,
      guard,
      corridors[0],
      [0, trayHeight + 0.107, -0.12],
      items
    )
  )
  const held = requireGeometry(cycle.stages[1].path.at(-1))
  const cut = requireGeometry(cycle.stages[2].path.at(-1))
  const load = requireGeometry(cycle.stages[4].path.at(-1))
  const settled = cycle.stages[5].path[0]

  return { station, guard, start, cycle, held, cut, load, settled }
}
