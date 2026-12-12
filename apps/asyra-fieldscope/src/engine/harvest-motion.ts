import { createHarvestClearance } from './harvester-clearance'
import type { assembleHarvester } from './harvester-rig'
import { mountedStation } from './harvest-station'
import { prepareCycle, type proposeCycle } from './harvest-cycle'
import { corridors } from './harvest-corridors'
import type { HarvestInventory, Candidate } from './harvest-inventory'
import type { PreparedScene } from '@asyra/fieldscope/site-geometry'
import type { Point, Session } from '../domain/harvester-session'
import type { Attempt, Refusal } from './harvest-selection'

type Guard = ReturnType<typeof createHarvestClearance>
type Cycle = NonNullable<ReturnType<typeof proposeCycle>>
type Rig = ReturnType<typeof assembleHarvester>
export interface Route extends Cycle {
  guard: Guard
  start: Session
  source: Candidate
}

export function* attemptRoute(
  site: PreparedScene,
  rig: Rig,
  inventory: HarvestInventory,
  source: Candidate,
  start: Session,
  options: Point[]
): Generator<Attempt, { route: Route } | { problem: Refusal }> {
  if (!mountedStation(source, rig.machine, start)) {
    return { problem: { reason: 'assembly' } }
  }

  const guard = createHarvestClearance(
    site,
    source,
    rig,
    inventory.items,
    inventory.harvested
  )
  const initial = guard.inspectPose(start, start, [0, 1, 2, 3])

  if (initial) {
    return { problem: initial }
  }

  let previous: Refusal | undefined
  let witnessed: Refusal | undefined
  let refusedLanding = false

  try {
    for (const recipe of corridors) {
      const deliver = prepareCycle(start, guard, recipe, inventory.items)

      if (!deliver) {
        previous = { reason: 'path' }
        continue
      }

      let approachChecked = false,
        direct = false

      for (const release of options) {
        if (previous) {
          yield { source, phase: 'retry', problem: previous }
        }

        const cycle = deliver(release)

        if (!cycle) {
          previous = { reason: 'basket' }
          refusedLanding = true
          continue
        }

        const { stages } = cycle
        const cut = stages[2].path[stages[2].path.length - 1]
        const blocked = guard.inspectPose(start, cut, [0, 1])

        if (blocked) {
          previous = blocked
          witnessed ??= blocked.collision ? blocked : undefined
          break
        }

        const path = stages.flatMap((s) => s.path)
        const total = path.length
        // A different tray IK goal changes only the final transfer, release and withdrawal.
        const transfer = total - stages[5].path.length - 1
        let step = approachChecked ? transfer : 0

        if (!approachChecked && !recipe.handoff) {
          const entry = stages[0].path[stages[0].path.length - 2]
          const shortcut = yield* sweep(guard, start, entry, {
            source,
            step,
            phase: 'checking',
            total
          })

          if (shortcut) {
            witnessed ??= shortcut.collision ? shortcut : undefined
            yield { source, phase: 'retry', problem: shortcut }
          } else {
            // Use the checked direct entry and still validate every remaining edge.
            step = stages[0].path.length - 1
            direct = true
          }
        }

        for (; step < total; step++) {
          if (step === transfer) {
            approachChecked = true
          }

          const before = step ? path[step - 1] : start
          const hit = yield* sweep(guard, before, path[step], {
            source,
            phase: 'checking',
            step,
            total
          })

          if (hit) {
            previous = hit
            witnessed ??= hit.collision ? hit : undefined
            break
          }
        }

        if (direct) {
          stages[0].path = stages[0].path.slice(-2)
        }

        if (step === total) {
          return { route: { ...cycle, guard, start, source } }
        }

        if (!approachChecked) {
          break
        }

        refusedLanding = true
      }
    }

    return {
      problem: refusedLanding
        ? { reason: 'basket' }
        : (witnessed ?? previous ?? { reason: 'path' })
    }
  } finally {
    rig.update(start)
  }
}

function* sweep(guard: Guard, from: Session, to: Session, progress: Attempt) {
  const steps = guard.checked(from, to)

  for (;;) {
    const result = steps.next()

    if (result.done) {
      return result.value
    }

    yield progress
  }
}

export function transitionAllowed(
  inventory: HarvestInventory,
  live: Session,
  next: Session,
  items = inventory.items
) {
  if (!inventory.permits(live, items)) {
    return false
  }

  const { fruit } = live

  if (!fruit.cut && next.fruit.cut) {
    return (
      fruit.holder === 0 &&
      next.fruit.holder === 0 &&
      live.arms[1].tool === 'shears' &&
      live.arms[0].tool === 'gripper'
    )
  }

  if (fruit.cut && fruit.holder === null && !fruit.settling && !fruit.placed) {
    return false
  }

  if (fruit.cut && fruit.holder !== null && next.fruit.holder === null) {
    return (
      inventory.atRelease(live, next) && next.fruit.placed && next.fruit.cut
    )
  }

  return true
}
