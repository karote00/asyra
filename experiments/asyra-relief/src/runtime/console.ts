import type { WeatherSummary } from '../domain/weather'
import type { DraftReport } from '../domain/logbook'
import core from '@asyra/core'
import { type Exercise, type Report } from '../domain/exercises'
import { Playback, Simulation, type Frame } from '../domain/simulation'
import { makeTerrain } from '../domain/terrain'
import { buildAtlas } from '../views/cartography'
import { createMap, type MapNodes } from '../views/map'
import { registerLog } from './log'
import { comparison } from './comparison'
import { AuxiliaryViews } from './cameras'
import { FrameMeter } from './metrics'
import { connectMonitor } from './link'
import { startSurface } from './surface'
import type { Monitor } from './monitor-contract'

export type Transport = Pick<Frame, 'live' | 'rate' | 'time' | 'edge'>
export const keys = {
  unit: 'flight.active',
  wall: 'flight.wall',
  weather: 'map.weather',
  reading: 'map.reading',
  overhead: 'flight.overhead',
  hold: 'flight.hold',
  stats: 'exercise.stats',
  playback: 'exercise.playback',
  telemetry: 'flight.status',
  area: 'map.zone',
  trails: 'map.paths'
} as const

export async function openConsole(
  nodes: MapNodes & {
    flight: HTMLElement
    trace: HTMLElement
    comparison: HTMLElement
    left: HTMLElement
    right: HTMLElement
  },
  exercise: Exercise,
  startWall = false
) {
  const atlas = buildAtlas(makeTerrain(exercise.id))
  const simulation = new Simulation(exercise)
  const meter = new FrameMeter()
  const cameras = new AuxiliaryViews()
  let flight: Monitor | undefined, trace: Monitor | undefined
  let closed = false
  let playing = false
  let selected = 0
  let angle = false
  let held: Frame | undefined
  let playback = new Playback(performance.now())
  let current = simulation.sample(playback.sample(performance.now()), selected)
  let lastTelemetry = -Infinity
  let stop: (() => void) | undefined
  let unsubscribe: (() => void) | undefined
  const map = createMap(nodes, atlas, simulation, (i) => actions.select(i))
  const liveView = comparison(
    atlas,
    () => ({ frame: current, edge: playback.edge(performance.now()), angle }),
    (now) => {
      meter.complete('live', now)
      if (!playing) {
        const stats = meter.read(now)

        if (stats) {
          core.setUIProperty(keys.stats, stats)
        }
      }
    }
  )
  const log = registerLog(exercise, () => project(performance.now(), true))

  core.defineUIProperty(keys.weather, { defaultValue: false })
  core.defineUIProperty(keys.reading, { defaultValue: null })
  core.defineUIProperty(keys.wall, { defaultValue: false })
  core.defineUIProperty(keys.unit, { defaultValue: 0 })
  core.defineUIProperty(keys.overhead, { defaultValue: false })
  core.defineUIProperty(keys.hold, { defaultValue: false })
  core.defineUIProperty(keys.stats, { defaultValue: [] })
  core.defineUIProperty(keys.area, { defaultValue: true })
  core.defineUIProperty(keys.trails, { defaultValue: true })
  core.defineUIProperty(keys.playback, {
    defaultValue: playback.sample(performance.now())
  })
  core.defineUIProperty(keys.telemetry, {
    defaultValue: { ...current.focus, time: current.time }
  })

  function project(now: number, force = false) {
    if (closed) {
      return
    }

    const transport = playback.sample(now)

    current = simulation.sample(transport, selected, log.sample(transport.time))
    const reading = map.show(current, log.visible())

    if (reading && core.getUIProperty(keys.reading) !== reading) {
      core.setUIProperty(keys.reading, reading)
    }

    flight?.show(held ?? current, angle)
    cameras.show(current)
    liveView.sync(current)
    trace?.show(current, angle)
    if (force || now - lastTelemetry >= 200) {
      lastTelemetry = now
      const image = held ?? current

      core.setUIProperty(keys.playback, transport)
      if (!held || force) {
        core.setUIProperty(keys.telemetry, { ...image.focus, time: image.time })
      }
    }
  }

  function control(time: number, rate: number) {
    const now = performance.now()

    playback.seek(time, now, rate)
    playing = rate > 0
    meter.reset(now)
    project(now, true)
  }

  const actions = core.defineFeature('exercise.control', undefined, {
    priority: 30,
    exclusive: true,
    api: {
      select(i: number) {
        if (!exercise.aircraft[i]) {
          throw new RangeError('Unknown aircraft')
        }

        selected = i
        held = undefined
        core.setUIProperty(keys.hold, false)
        core.setUIProperty(keys.unit, i)
        project(performance.now(), true)
      },

      locate() {
        map.focus(current.focus)
      },

      inspect(site: Report) {
        map.focus(site)
      },

      zoom(factor: number) {
        map.zoom(factor)
      },

      reset: map.reset,

      paths() {
        core.setUIProperty(keys.trails, map.togglePaths())
      },

      weather() {
        const enabled = map.weather()

        core.setUIProperty(keys.weather, enabled)
        if (!enabled) {
          core.setUIProperty(keys.reading, null)
        }

        project(performance.now(), true)
      },

      measure: map.measure,

      inspectPeak(sample: WeatherSummary) {
        if (!core.getUIProperty(keys.weather)) {
          return
        }

        control(sample.time, 0)
        map.inspectPeak(sample.time, sample.location)
      },

      area() {
        core.setUIProperty(keys.area, map.toggleArea())
      },

      overhead() {
        angle = !angle
        core.setUIProperty(keys.overhead, angle)
        project(performance.now(), true)
      },

      compare() {
        const open = liveView.toggle()

        if (closed) {
          return
        }

        meter.reset(performance.now(), undefined, open)
        core.setUIProperty(keys.stats, [])
        if (open && current.live && !held) {
          control(current.time - 30, 1)
        } else {
          project(performance.now(), true)
        }
      },

      wall() {
        const open = cameras.toggle()

        core.setUIProperty(keys.wall, open)
        core.setUIProperty(keys.stats, [])
        meter.reset(performance.now(), open)
        project(performance.now(), true)
      },

      hold() {
        held = held ? undefined : current
        core.setUIProperty(keys.hold, !!held)
        meter.reset(performance.now())
        project(performance.now(), true)
      },

      seek(time: number) {
        control(time, 0)
      },

      skip(seconds: number) {
        control(current.time + seconds, 0)
      },

      speed(rate: number) {
        control(current.time, rate)
      },

      live() {
        control(Number.MAX_SAFE_INTEGER, 1)
      },

      add(draft: DraftReport) {
        return log.api.add(draft, map.target(), current.time)
      },

      currentTime: () => current.time,

      find: log.find,

      respond(report: Report, note: string, reviewed: boolean) {
        return log.api.respond(report, note, reviewed, current.time)
      },

      replay: log.api.replay
    }
  }).api

  async function dispose() {
    if (closed) {
      return
    }

    closed = true
    playing = false
    unsubscribe?.()
    stop?.()
    map.dispose()
    await Promise.all([
      cameras.dispose(),
      liveView.dispose(),
      flight?.dispose(),
      trace?.dispose(),
      core.destroy()
    ])
  }

  try {
    stop = await startSurface(nodes.surface, map.resize, true)
    log.initialize()

    const seek = (time: number) => actions.seek(time)

    const results = await Promise.allSettled([
      cameras.prepare(nodes, (key) => ({
        atlas,
        seek,

        rendered: () => meter.complete(key, performance.now())
      })),
      liveView.prepare(nodes.comparison),
      connectMonitor(nodes.flight, 'flight', {
        atlas,
        seek,

        rendered: () => meter.complete('flight', performance.now())
      }).then((m) => {
        flight = m
      }),
      connectMonitor(nodes.trace, 'trace', {
        atlas,
        seek,

        rendered: () => meter.complete('trace', performance.now())
      }).then((m) => {
        trace = m
      })
    ])

    for (const result of results) {
      if (result.status === 'rejected') {
        throw result.reason
      }
    }

    const start = performance.now()

    playback = new Playback(start, log.startTime)
    meter.reset(start)
    playing = true
    // Only a completed map frame advances the clock. Each monitor's own
    // Render scheduler coalesces its pending projection before drawing.
    unsubscribe = core.subscribeToFrameComplete(() => {
      const now = performance.now()

      meter.complete('map', now)
      const stats = meter.read(now)

      if (stats) {
        core.setUIProperty(keys.stats, stats)
      }

      if (playing && !closed) {
        project(now)
      }
    })
    project(start, true)
    if (startWall) {
      actions.wall()
      actions.compare()
      actions.weather()
    }

    return { actions, dispose }
  } catch (error) {
    await dispose()
    throw error
  }
}

export type Commands = Awaited<ReturnType<typeof openConsole>>['actions']
