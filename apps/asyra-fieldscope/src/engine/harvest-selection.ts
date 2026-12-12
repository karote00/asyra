import {
  armBase,
  lengths,
  toolPoint,
  type Session
} from '../domain/harvester-session'
import { landingOptions } from '../domain/harvest-basket'
import type { HarvestInventory, Candidate } from './harvest-inventory'
import type { HarvestContact } from './harvester-contact'
import { searchLimit } from './harvest-station'

export interface Refusal {
  reason: string
  collision?: { arm: number; contact: HarvestContact }
}
export interface Attempt {
  source: Candidate
  phase: 'checking' | 'retry' | 'deferred'
  problem?: Refusal
  step?: number
  total?: number
}
export type Outcome =
  'capacity' | 'insufficient' | 'obstructed' | 'unverified' | 'unavailable'
export type Zone = 'forward' | 'far'

/** A bottom-up pass on the aisle side of each forward plant. The far sector
 * stops one upper link before the front shoulder. */
export function harvestOrder(
  candidates: Candidate[],
  live: Session,
  zone: Zone
) {
  const shoulder = armBase(0)
  const boundary = zone === 'far' ? shoulder[2] - lengths[0] : 0
  const byPlant = new Map<string, Candidate>()

  for (const source of candidates) {
    const { selected, target } = source

    if (
      selected.source.maturity !== 'ripe' ||
      selected.source.occlusion !== 'clear' ||
      !target.pedicel ||
      target.center[2] >= boundary ||
      selected.position[0] > selected.plant.position[0]
    ) {
      continue
    }

    const key = selected.plant.position.join(',')
    const other = byPlant.get(key)

    if (
      !other ||
      other.target.center[1] > target.center[1] ||
      (other.target.center[1] === target.center[1] &&
        other.selected.id > selected.id)
    ) {
      byPlant.set(key, source)
    }
  }

  const hand = toolPoint(live, 0, live.fruit.gripOffset)

  const reach = (s: Candidate) =>
    Math.hypot(...s.target.center.map((v, i) => v - hand[i]))

  return [...byPlant.values()].sort(
    (a, b) =>
      a.target.center[2] - b.target.center[2] ||
      reach(a) - reach(b) ||
      a.selected.id.localeCompare(b.selected.id)
  )
}

type TrySource<T> = (
  source: Candidate,
  start: Session,
  options: ReturnType<typeof landingOptions>
) => Generator<Attempt, { route: T } | { problem: Refusal }>

export function* selectNext<T>(
  queue: Candidate[],
  live: Session,
  inventory: HarvestInventory,
  attempt: TrySource<T>
) {
  let contacts = 0
  const eligible = queue.length

  while (queue.length) {
    const source = queue[0]

    queue.shift()
    const start = inventory.preview(source, live)

    if (!start) {
      return { outcome: 'unavailable' as const }
    }

    const options = landingOptions(source.target, inventory.items)

    if (!options.length) {
      return { outcome: 'capacity' as const, source }
    }

    yield { source, phase: 'checking' } as Attempt
    const result = yield* attempt(source, start, options)

    if ('route' in result) {
      return { ...result, source, start }
    }

    if (result.problem.reason === 'basket') {
      return { outcome: 'capacity' as const, source, problem: result.problem }
    }

    if (result.problem.collision) {
      contacts++
    }

    yield { source, phase: 'deferred', problem: result.problem } as Attempt
  }

  return { outcome: searchLimit(eligible, 1, eligible, contacts) }
}
