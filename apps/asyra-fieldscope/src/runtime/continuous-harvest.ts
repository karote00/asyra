import { initialLayer, type BasketLoad } from '../domain/harvest-basket'
import type { Session } from '../domain/harvester-session'
import type { PreparedScene } from '@asyra/fieldscope/site-geometry'
import {
  harvestSegmentMs,
  sampleHarvestPath
} from '../engine/harvester-clearance'
import { HarvestInventory, type Candidate } from '../engine/harvest-inventory'
import {
  attemptRoute,
  transitionAllowed,
  type Route
} from '../engine/harvest-motion'
import {
  harvestOrder,
  selectNext,
  type Attempt,
  type Zone,
  type Outcome
} from '../engine/harvest-selection'
import { mountedStation } from '../engine/harvest-station'
import type { assembleHarvester } from '../engine/harvester-rig'
import type { HarvestStage } from '../engine/harvester-rehearsal'

export interface RunOptions {
  load: BasketLoad
  zone: Zone
}
interface Port {
  site: PreparedScene
  rig: ReturnType<typeof assembleHarvester>
  candidates: Candidate[]
  isCurrent: () => boolean
  getSession: () => Session
  switchSource: (target: Candidate, session: Session) => void
  update: (session: Session) => void
  contact: (event?: Attempt) => void
}
type Phase =
  | HarvestStage
  | 'checking'
  | 'rechecking'
  | 'paused'
  | 'done'
  | 'stopped'
  | Outcome
export interface Progress {
  phase: Phase
  source?: Candidate
  last?: Attempt
  step: number
  total: number
  held: boolean
  detached: boolean
  rolling: boolean
  ended: boolean
}

export function continuousHarvest(port: Port, options: RunOptions) {
  const { site, rig } = port
  let pose = port.getSession()
  const initial = pose.target ? initialLayer(options.load, pose.target) : []
  const inventory = new HarvestInventory(initial)
  const queue = harvestOrder(port.candidates, pose, options.zone)
  const listeners = new Set<() => void>()

  const startSearch = () =>
    selectNext<Route>(queue, pose, inventory, (source, start, options) =>
      attemptRoute(site, rig, inventory, source, start, options)
    )

  let search = startSearch()
  let route: Route | undefined
  let segments: { stage: HarvestStage; from: Session; to: Session }[] = []
  let elapsed = 0
  let progress: Progress = {
    phase: 'checking',
    step: 0,
    total: 0,
    held: false,
    detached: false,
    rolling: false,
    ended: false
  }
  let resumePhase: Phase = 'checking'
  let frame = 0,
    previous = 0
  let review: ReturnType<Route['guard']['checked']> | undefined
  let pausedPose = ''

  function publish(change: Partial<Progress>) {
    const next = {
      ...progress,
      ...change,
      held: pose.fruit.holder !== null,
      detached: pose.fruit.cut,
      rolling: pose.fruit.settling
    }

    if (
      (Object.keys(next) as (keyof Progress)[]).every(
        (k) => progress[k] === next[k]
      )
    ) {
      return
    }

    progress = next
    listeners.forEach((notify) => notify())
  }

  function finish(phase: Phase) {
    if (progress.ended) {
      return
    }

    cancelAnimationFrame(frame)
    frame = 0
    inventory.cancel()
    search.return({ outcome: 'unavailable' })
    review?.return(null)
    rig.update(pose)
    port.contact()
    publish({ phase, ended: true })
  }

  function active(requireAssembly = false) {
    return (
      port.isCurrent() &&
      port.getSession() === pose &&
      (!requireAssembly ||
        !route ||
        mountedStation(route.source, rig.machine, pose))
    )
  }

  function preview(source: Candidate) {
    if (progress.source === source) {
      return
    }

    const next = inventory.preview(source, pose)

    if (!next) {
      return
    }

    port.switchSource(source, next)
    pose = next
    publish({ source })
  }

  function plan() {
    const until = performance.now() + 10

    try {
      do {
        const next = search.next()

        if (next.done) {
          const result = next.value

          if (result.outcome) {
            if (result.source) {
              preview(result.source)
            }

            return finish(result.outcome)
          }

          route = result.route
          if (!active(true)) {
            return finish('unavailable')
          }

          const live = inventory.begin(route.source, pose, route.landing)

          if (!live) {
            return finish('unavailable')
          }

          port.contact()
          port.switchSource(route.source, live)
          pose = live
          let from = pose

          segments = route.stages.flatMap(({ stage, path }) =>
            path.map((to) => {
              const segment = { stage, from, to }

              from = to

              return segment
            })
          )
          publish({ phase: segments[0].stage, step: 0, total: segments.length })

          return
        }

        const attempt = next.value

        preview(attempt.source)
        if (attempt.phase !== 'checking') {
          port.contact(attempt)
          publish({ last: attempt })

          return
        }

        publish({
          source: attempt.source,
          step: attempt.step ?? 0,
          total: attempt.total ?? 0
        })
      } while (performance.now() < until)
    } finally {
      // Motion previews use the same installed rig. Restore the displayed joints before yielding.
      rig.update(pose)
    }
  }

  function move(delta: number) {
    const segment = segments[0]

    if (!route || !segment) {
      return finish('unavailable')
    }

    if (review) {
      const until = performance.now() + 10

      try {
        do {
          const step = review.next()

          if (step.done) {
            review = undefined
            if (step.value) {
              return finish('unavailable')
            }

            publish({ phase: segment.stage })

            return
          }
        } while (performance.now() < until)
      } finally {
        rig.update(pose)
      }

      return
    }

    // Consume verified edges in order, even if the display is slower than
    // one edge. Publish once per frame and always stop at a phase boundary.
    elapsed += delta
    while (segments.length) {
      const edge = segments[0]

      if (!pose.fruit.placed && !transitionAllowed(inventory, pose, edge.to)) {
        port.update(pose)

        return finish('unavailable')
      }

      const sample = sampleHarvestPath(edge.from, [edge.to], elapsed)

      pose = sample.pose
      if (!sample.done) {
        break
      }

      elapsed -= harvestSegmentMs
      segments.shift()
      const settled = !edge.from.fruit.placed && pose.fruit.placed

      if (settled || segments[0]?.stage !== segment.stage) {
        elapsed = 0
        if (settled && !inventory.settle(pose)) {
          port.update(pose)

          return finish('unavailable')
        }

        break
      }
    }

    port.update(pose)
    if (!segments.length) {
      if (inventory.count === 3) {
        return finish('done')
      }

      route = undefined
      search = startSearch()
      publish({
        phase: 'checking',
        step: 0,
        total: 0,
        source: undefined,
        last: undefined
      })

      return
    }

    publish({
      phase: segments[0].stage,
      step: progress.total - segments.length
    })
  }

  function tick(time: number) {
    frame = 0
    if (progress.ended || progress.phase === 'paused') {
      return
    }

    if (!active()) {
      return finish('unavailable')
    }

    const delta = previous ? Math.max(0, time - previous) : 0

    previous = route && !review ? time : 0
    if (route) {
      move(delta)
    } else {
      plan()
    }

    if (!progress.ended) {
      frame = requestAnimationFrame(tick)
    }
  }

  function schedule() {
    if (!frame && !progress.ended) {
      previous = 0
      frame = requestAnimationFrame(tick)
    }
  }

  return {
    initial,
    inventory,

    get: () => progress,

    subscribe(listener: () => void) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },

    start() {
      if (progress.phase !== 'paused') {
        schedule()
      }
    },

    pause() {
      if (progress.ended || progress.phase === 'paused') {
        return
      }

      cancelAnimationFrame(frame)
      frame = 0
      pausedPose = JSON.stringify([pose, inventory.items])
      resumePhase = progress.phase
      publish({ phase: 'paused' })
    },

    resume() {
      if (progress.phase !== 'paused') {
        return
      }

      if (
        !active(true) ||
        pausedPose !== JSON.stringify([pose, inventory.items])
      ) {
        return finish('unavailable')
      }

      if (route) {
        const segment = segments[0]

        if (!pose.fruit.placed && !inventory.permits(pose)) {
          return finish('unavailable')
        }

        review?.return(null)
        review = route.guard.checked(segment.from, segment.to)
        publish({ phase: 'rechecking' })
      } else {
        publish({ phase: resumePhase })
      }

      schedule()
    },

    stop: () => finish('stopped')
  }
}

export type HarvestRun = ReturnType<typeof continuousHarvest>
