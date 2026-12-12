import core from '@asyra/core'
import { comparePeaks } from '../domain/response'
import { Clock, Twin, defaults } from '../domain/model'
import { sites, start, end, clamp } from '../domain/district'
import { buildAtlas } from '../render/atlas'
import { createCity } from '../render/city'
import { registerPlans } from './household'
import { active, Meter } from './metrics'
import { startSurface } from './surface'
import {
  panes,
  type Inputs,
  type Panel,
  type Remote,
  type Commands
} from './types'
import { english, t } from '../i18n/text'

function element(id: string) {
  const el = document.getElementById(id)

  if (!el) {
    throw new Error('Missing ' + id)
  }

  return el
}

export const names = {
  city: 'City model',
  orbital: 'Orbital comparison',
  section: 'Section',
  response: 'Seismic response',
  time: 'Time',
  floor: 'Floor plan',
  relay: 'Relay'
}
export const keys = {
  choice: 'model.selection',
  home: 'model.preparation',
  time: 'clock.time',
  speed: 'clock.speed',
  summary: 'model.summary',
  stats: 'clock.stats',
  itinerary: 'model.itinerary',
  study: 'model.peaks'
}

async function connect(name: Panel, inputs: Inputs): Promise<Remote> {
  const iframe = document.createElement('iframe')

  iframe.src = './panel.html' + (english ? '?lang=en' : '')
  iframe.title = t(names[name])
  const ready = new Promise<void>((resolve, reject) => {
    iframe.onload = () => resolve()
    iframe.onerror = () => reject(new Error('Panel load failed'))
  })

  element(name).replaceChildren(iframe)
  try {
    await ready
    const mount = iframe.contentWindow?.mountPane

    if (!mount) {
      throw new Error('Panel unavailable - ' + name)
    }

    const view = await mount(name, inputs)

    return {
      show: view.show,

      async dispose() {
        try {
          await view.dispose()
        } finally {
          iframe.remove()
        }
      }
    }
  } catch (error) {
    iframe.remove()
    throw error
  }
}

export async function openTwin(initialHome: boolean) {
  const atlas = buildAtlas()
  const model = new Twin(),
    clock = new Clock(),
    meter = new Meter()
  const remotes = new Map<Panel, Remote>()
  let home = initialHome,
    choice = defaults()
  const city = createCity(element('city'), element('pins'), atlas, (i) =>
    actions.select({ site: i })
  )
  const plans = registerPlans(() => {
    if (home && choice.destination !== plans.destination(choice.site)) {
      actions.select({ destination: plans.destination(choice.site) })
    }
  })

  if (home) {
    choice.destination = plans.destination(choice.site)
  }

  for (const [key, value] of Object.entries({
    choice,
    home,
    time: start,
    speed: 0,
    stats: [],
    summary: null,
    itinerary: { entries: [] },
    study: { peaks: comparePeaks(model.signals) }
  })) {
    core.defineUIProperty(keys[key as keyof typeof keys], {
      defaultValue: value
    })
  }

  let previous = -Infinity,
    disposed = false,
    lastSpeed = -1
  let previewed: typeof choice | undefined

  function publish(now: number, force = false) {
    if (disposed) {
      return
    }

    const at = clock.read(now)
    const f = model.sample(at, choice)

    for (const [name, view] of remotes) {
      if (active(name, home)) {
        view.show(f)
      }
    }

    city.show(f)
    if (home && previewed !== choice) {
      previewed = choice
      core.setUIProperty(keys.itinerary, { entries: model.itinerary(choice) })
    }

    if (force || Math.floor(at) !== previous) {
      previous = Math.floor(at)
      core.setUIProperty(keys.time, previous)
      core.setUIProperty(keys.summary, {
        network: f.network,
        basePeak: f.basePeak,
        retroPeak: f.retroPeak,
        condition: f.conditions[choice.site],
        stage: f.stage,
        paths: f.paths,
        shaking: f.shaking
      })
    }

    if (lastSpeed !== clock.speed) {
      lastSpeed = clock.speed
      core.setUIProperty(keys.speed, lastSpeed)
    }
  }

  function play(at: number, speed: number) {
    const now = performance.now()

    clock.set(at, speed, now)
    meter.reset(now, home)
    core.setUIProperty(keys.stats, [])
    publish(now, true)
  }

  const api: Commands = {
    select(change) {
      const next = { ...choice, ...change }

      if (home) {
        next.destination = plans.destination(next.site)
      }

      next.floor = clamp(next.floor, 1, sites[next.site].levels)
      choice = next
      core.setUIProperty(keys.choice, choice)
      publish(performance.now(), true)
    },

    seek(time) {
      play(time, 0)
    },

    speed(value) {
      const current = clock.read(performance.now())

      play(current >= end && value ? start : current, value)
    },

    camera: city.camera,

    mode(value) {
      home = value
      if (home) {
        choice = { ...choice, destination: plans.destination(choice.site) }
        core.setUIProperty(keys.choice, choice)
      }

      core.setUIProperty(keys.home, home)
      const url = new URL(location.href)

      if (home) {
        url.searchParams.set('mode', 'home')
      } else {
        url.searchParams.delete('mode')
      }

      history.replaceState(null, '', url)
      play(home ? start : -4, home ? 0 : 1)
    }
  }
  const { api: actions } = core.defineFeature('district.operate', undefined, {
    priority: 25,
    exclusive: true,
    api: { ...api }
  })
  let stop: (() => void) | undefined, off: (() => void) | undefined

  async function dispose() {
    if (disposed) {
      return
    }

    disposed = true
    off?.()
    stop?.()
    city.dispose()
    await Promise.all([
      ...Array.from(remotes.values(), (v) => v.dispose()),
      core.destroy()
    ])
  }

  try {
    stop = await startSurface(element('city'), city.resize)
    plans.initialize()
    const results = await Promise.allSettled(
      panes
        .filter((name) => name !== 'city')
        .map(async (name) => {
          const view = await connect(name, {
            atlas,
            actions,

            complete: () => meter.complete(name, performance.now())
          })

          remotes.set(name, view)
        })
    )

    for (const result of results) {
      if (result.status === 'rejected') {
        throw result.reason
      }
    }

    off = core.subscribeToFrameComplete(() => {
      if (disposed || !clock.speed) {
        return
      }

      const now = performance.now()

      meter.complete('city', now)
      const stats = meter.read(now)

      if (stats) {
        core.setUIProperty(keys.stats, stats)
      }

      publish(now)
    })
    play(home ? start : 29, home ? 0 : 1)

    return { actions: { ...actions, ...plans.api }, dispose }
  } catch (error) {
    await dispose()
    throw error
  }
}

export type Ops = Awaited<ReturnType<typeof openTwin>>['actions']
