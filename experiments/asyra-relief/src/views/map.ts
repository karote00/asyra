import { labels as planLabels, exclusions } from '../domain/map-labels'
import core from '@asyra/core'
import {
  createOverlayLayerRegistration,
  type OverlayCanvas
} from '@asyra/render'
import {
  hex,
  point,
  type Point,
  type Report,
  type Exercise
} from '../domain/exercises'
import type { Frame, Simulation } from '../domain/simulation'
import {
  center,
  extent,
  viewport,
  zoomAt,
  type Size,
  type View
} from '../domain/viewport'
import { weatherLayer } from './weather'
import { flatLayer } from '../runtime/flat'
import { registerNavigation } from '../runtime/input'
import type { Atlas } from './cartography'

export const viewKey = 'map.projection'

export interface MapNodes {
  surface: HTMLElement
  base: HTMLElement
  labels: HTMLElement
  fleet: HTMLElement
  scale: HTMLElement
}

export function places(exercise: Exercise) {
  if (exercise.id === 'fire') {
    return [
      ['Cedar Pass', 490, 193],
      ['Highlands', 807, 218],
      ['Lake School', 254, 384],
      ['South Fork', 490, 613],
      ['Pine Flats', 740, 489]
    ] as const
  }

  return [
    ['North Mill', 610, 136],
    ['Westhaven', 243, 257],
    ['Eastbank', 746, 385],
    ['Lower Grove', 225, 508],
    ['Spring Bluff', 745, 569]
  ] as const
}

function position(el: HTMLElement, p: Point) {
  el.style.transform = 'translate3d(' + p.x + 'px,' + p.y + 'px,0)'
}

function craft(
  canvas: OverlayCanvas,
  at: Point,
  angle: number,
  color: number,
  selected: boolean,
  time: number
) {
  const a = Math.cos(angle),
    b = Math.sin(angle)

  const vertex = (x: number, y: number) =>
    point(at.x + x * a - y * b, at.y + x * b + y * a)

  if (selected) {
    const pulse = (time % 2) / 2

    canvas.circle(at, 21 + pulse * 17, { color, alpha: 0.12 * (1 - pulse) })
    canvas.circle(at, 21, { color, alpha: 0.14 }, { color, width: 1.6 })
  }

  canvas.circle(at, 15, 0x102128, { color, width: 1 })
  canvas.polygon(
    [vertex(10, 0), vertex(-7, 7), vertex(-4, 0), vertex(-7, -7)],
    color
  )
}

export function createMap(
  nodes: MapNodes,
  atlas: Atlas,
  simulation: Simulation,
  select: (i: number) => void
) {
  let view = viewport({ width: 1, height: 1 })

  core.defineUIProperty(viewKey, {
    defaultValue: { x: view.x, y: view.y, scale: view.scale }
  })
  let frame: Frame | undefined
  let weather: ReturnType<typeof weatherLayer> | undefined
  let peak: { time: number; location: Point } | undefined
  let paths = true
  let area = true
  let dirty = true
  let sites: readonly Point[] = []
  let obstacles = exclusions(view, sites)
  const tags = Array.from(nodes.fleet.querySelectorAll('button'))
  const labels = Array.from(
    nodes.labels.querySelectorAll<HTMLElement>('[data-x]')
  ).map((el) => ({
    el,
    p: point(Number(el.dataset.x), Number(el.dataset.y))
  }))
  let raster = atlas.marked

  nodes.base.replaceChildren(raster)

  const invalidate = flatLayer('exercise.aircraft', (canvas) => {
    if (!frame) {
      return
    }

    const { poses, selected, time } = frame

    if (peak) {
      const at = view.project(peak.location)

      canvas.circle(
        at,
        15,
        { color: 0x0b141c, alpha: 0.7 },
        { color: 0xfff8e5, width: 2 }
      )
      canvas.circle(at, 5, 0xfff8e5)
    }

    const dots = poses.map(view.project)
    const positions = planLabels(view, dots, obstacles, selected)

    poses.forEach((pose, i) => {
      const at = dots[i]

      craft(
        canvas,
        at,
        pose.heading,
        simulation.exercise.aircraft[i].color,
        selected === i,
        time
      )
      const location = positions[i]

      tags[i].hidden = !location
      if (location) {
        position(tags[i], location)
      }
    })
  })

  core.registerRenderLayer(
    createOverlayLayerRegistration({
      name: 'exercise.paths',
      zIndex: -1,

      update(canvas) {
        if (!dirty) {
          return false
        }

        dirty = false
        canvas.clear()
        if (paths) {
          simulation.trails.forEach((trail, index) => {
            const color = simulation.exercise.aircraft[index].color
            const line = trail.map(view.project)

            for (let i = 0; i < line.length - 1; i += 2) {
              canvas.line(line[i], line[i + 1], { color, width: 1.5 })
            }
          })
        }

        return true
      }
    })
  )

  function move(next: View) {
    view = next
    obstacles = exclusions(view, sites)
    weather?.move(view)
    const { scale, x, y } = view

    core.setUIProperty(viewKey, { scale, x, y })

    raster.style.transform =
      'translate3d(' + x + 'px,' + y + 'px,0) scale(' + scale / 2 + ')'
    labels.forEach(({ el, p }) => {
      const at = view.project(p)

      el.hidden =
        at.x < 65 ||
        at.x > view.width - 65 ||
        at.y < 24 ||
        at.y > view.height - 78
      position(el, at)
    })
    const meters =
      [2000, 1000, 500, 250, 100].find((m) => (m / 10) * scale <= 130) ?? 100

    nodes.scale.style.width = (meters / 10) * scale + 'px'
    nodes.scale.textContent =
      meters >= 1000 ? meters / 1000 + ' km' : meters + ' m'
    dirty = true
    invalidate()
  }

  function zoom(
    factor: number,
    anchor = point(view.width / 2, view.height / 2)
  ) {
    move(zoomAt(view, factor, anchor))
  }

  const release = registerNavigation(
    nodes.surface,
    (start) => {
      const initial = view

      function pan(p: Point) {
        const dx = (start.x - p.x) / initial.scale
        const dy = (start.y - p.y) / initial.scale

        move(
          viewport(
            initial,
            point(initial.target.x + dx, initial.target.y + dy),
            initial.zoom
          )
        )
      }

      return {
        start,
        move: pan,

        end(p) {
          if (Math.hypot(start.x - p.x, start.y - p.y) > 4) {
            pan(p)

            return
          }

          const selected = frame?.poses.findIndex((pose) => {
            const dot = view.project(pose)

            return Math.hypot(dot.x - p.x, dot.y - p.y) < 22
          })

          if (selected !== undefined && selected >= 0) {
            select(selected)
          }
        },

        cancel() {
          move(initial)
        }
      }
    },
    (anchor, delta) => zoom(Math.exp(-delta / 400), anchor)
  )

  tags.forEach((tag, i) => {
    tag.style.color = hex(simulation.exercise.aircraft[i].color)
  })
  nodes.base.style.width = extent.width + 'px'

  return {
    show(value: Frame, visible: readonly Point[]) {
      if (visible !== sites) {
        sites = visible
        obstacles = exclusions(view, sites)
      }

      frame = value
      if (peak && (value.time !== peak.time || value.rate > 0)) {
        peak = undefined
      }

      invalidate()

      return weather?.present(value.time)
    },

    resize(size: Size) {
      move(viewport(size, view.target, view.zoom))
    },

    zoom,

    target: () => view.target,

    reset() {
      move(viewport(view, center))
    },

    focus(site: Report | Point) {
      peak = undefined
      move(viewport(view, site, Math.max(view.zoom, 1.65)))
    },

    inspectPeak(time: number, location: Point) {
      peak = { time, location }
      move(viewport(view, location, Math.max(view.zoom, 2)))
    },

    measure(site: Point, time: number) {
      return weather?.at(site, time)
    },

    togglePaths() {
      paths = !paths
      dirty = true
      invalidate()

      return paths
    },

    toggleArea() {
      area = !area
      const next = area ? atlas.marked : atlas.plain

      next.style.transform = raster.style.transform
      raster.replaceWith(next)
      raster = next

      return area
    },

    weather() {
      if (weather) {
        peak = undefined
        weather.dispose()
        weather = undefined
      } else {
        weather = weatherLayer(atlas.terrain, nodes.base)
        weather.move(view)
      }

      return !!weather
    },

    dispose() {
      weather?.dispose()
      release()
    }
  }
}
