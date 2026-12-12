import type { Plot, Resources } from './plot'
import { ink, line, rect, tap, pulse } from './plot'
import {
  sites,
  point as p,
  clamp,
  tones,
  damage,
  stamp
} from '../domain/district'
import { span, depth } from './atlas'
import { t } from '../i18n/text'
import type { Frame } from '../domain/model'

const projection = (w: number, h: number) => {
  const scale = Math.max(w / span, h / depth, Math.min(w / 580, h / 255))

  return { scale, x: w / 2 + 42 * scale, y: h / 2 + 6 * scale }
}

export function orbital({
  atlas,
  host,
  labels,
  actions,
  invalidate
}: Resources): Plot {
  const images = [
    document.createElement('canvas'),
    document.createElement('canvas')
  ]

  for (const layer of images) {
    layer.width = span
    layer.height = depth
    layer.style.transformOrigin = '0 0'
    layer.style.pointerEvents = 'none'
    host.prepend(layer)
  }

  let split = 0.42,
    version = 0
  const used: HTMLCanvasElement[] = []

  function wipe(ratio: number) {
    split = clamp(ratio, 0.04, 0.96)
    version++
    invalidate()
  }

  return {
    key: (f) =>
      [f.network.image, f.choice.retrofit, version, f.choice.site].join('-'),

    render(c, f, w, h) {
      const { scale, x, y } = projection(w, h)
      const left = x - (span * scale) / 2,
        top = y - (depth * scale) / 2

      images.forEach((layer, i) => {
        const source = atlas.shot(
          i === 1 ? 0 : f.network.deliveredStage,
          f.choice.retrofit
        )

        if (used[i] !== source) {
          layer.getContext('2d')?.drawImage(source, 0, 0, span, depth)
          used[i] = source
        }

        layer.style.transform =
          'translate(' + left + 'px,' + top + 'px) scale(' + scale + ')'
        if (i === 0) {
          layer.style.clipPath =
            'inset(0 0 0 ' + (split * w - left) / scale + 'px)'
        }
      })
      const boundary = w * split
      const states = damage(f.network.deliveredStage, f.choice.retrofit)

      sites.forEach((s, i) => {
        const cx = x + s.x * scale,
          cy = y + s.y * scale
        const color = cx < boundary ? ink.white : tones[states[i]]
        const r = 12

        c.circle(p(cx, cy), r, ink.dark, { color, width: 1.6 })
        labels.at('s' + s.id, s.id, cx, cy, '#ffffff', 0.5, 12)
      })
      line(c, boundary, 0, boundary, h, ink.white, 1.8)
      c.circle(p(boundary, h / 2), 9, ink.white)
      for (const sign of [-1, 1]) {
        line(
          c,
          boundary + sign * 2,
          h / 2 - 3,
          boundary + sign * 5,
          h / 2,
          ink.dark,
          1.5
        )
        line(
          c,
          boundary + sign * 2,
          h / 2 + 3,
          boundary + sign * 5,
          h / 2,
          ink.dark,
          1.5
        )
      }

      labels.at('old', t('Before'), 9, 15, '#ddedff', 0, 11, true)
      labels.at(
        'new',
        f.network.image
          ? t('Acquired') + ' ' + stamp(f.network.scene.capture)
          : t('Before only'),
        w - 9,
        15,
        '#b7ffeb',
        1,
        11,
        true
      )
    },

    draw(c, f, w, h) {
      const { scale, x, y } = projection(w, h)

      c.circle(
        p(x + f.building.x * scale, y + f.building.y * scale),
        15 + 4 * pulse(f),
        { color: ink.teal, alpha: 0.06 },
        { color: ink.teal, width: 1.8 }
      )
      if (f.network.inFlight) {
        line(c, w * split, h * pulse(f), w, h * pulse(f), ink.gold, 2)
      }
    },

    gesture(start, f, w, h) {
      const initial = split,
        { scale, x, y } = projection(w, h)
      const i = sites.findIndex(
        (s) =>
          Math.hypot(x + s.x * scale - start.x, y + s.y * scale - start.y) < 19
      )

      if (i !== -1 && Math.abs(split * w - start.x) > 7) {
        return tap(() => actions.select({ site: i }))
      }

      return {
        move: (q) => wipe(q.x / w),

        end: (q) => wipe(q.x / w),

        cancel: () => wipe(initial)
      }
    }
  }
}

function floorGeometry(w: number, h: number) {
  const side = Math.min(48, w * 0.13),
    rw = (w - 2 * side - 26) / 2,
    rh = (h - 55) / 2
  const rooms = Array.from({ length: 4 }, (_, i) =>
    p(side + 9 + (i % 2) * (rw + 8), i >= 2 ? h - rh - 9 : 9)
  )

  return { rooms, rw, rh, side }
}

function floorPath(
  f: Frame,
  w: number,
  h: number,
  { rooms, rw, rh, side }: ReturnType<typeof floorGeometry>
) {
  const a = rooms[f.choice.room]
  const x = a.x + rw / 2,
    y = a.y + rh / 2
  const end = f.paths.route?.exit === 0 ? side / 2 : w - side / 2

  return [p(x, y), p(x, h / 2), p(end, h / 2)]
}

export function floorPlan({ labels, actions }: Resources): Plot {
  let path: ReturnType<typeof floorPath>

  return {
    key: (f) => f.paths,

    render(c, f, w, h) {
      const geometry = floorGeometry(w, h)
      const { rooms, rw, rh, side } = geometry

      path = floorPath(f, w, h, geometry)

      rect(c, 7, 7, w - 14, h - 14, 0x253442, 0x8294a5, 2)
      rooms.forEach(({ x, y }, i) => {
        const active = f.choice.room === i
        const blocked = f.paths.blocked[i % 2]
        const fill = blocked ? 0x49343b : 0x182935

        rect(
          c,
          x,
          y,
          rw,
          rh,
          active ? 0x174b50 : fill,
          active ? ink.teal : 0x708493,
          1.4
        )
        const door = y < h / 2 ? y + rh : y

        line(c, x + rw / 2 - 9, door, x + rw / 2 + 9, door, 0x253442, 3)
        line(
          c,
          x + rw / 2 - 9,
          door,
          x + rw / 2 - 2,
          door + (i < 2 ? -1 : 1) * 9,
          ink.white
        )
        labels.at(
          'room' + i,
          String(f.choice.floor) + '0' + (i + 1),
          x + 8,
          y + rh / 2,
          active ? '#82eed9' : '#b6c7d4',
          0
        )
      })
      for (const [i, blocked] of f.paths.blocked.entries()) {
        const x = i === 0 ? 7 : w - side + 2

        rect(c, x, 9, side - 9, h - 18, blocked ? 0x58373b : 0x183e40)
        for (let n = 0; n < 10; n++) {
          const top = 13 + (n * (h - 26)) / 9

          line(c, x + 4, top, x + side - 13, top, blocked ? 0x985553 : 0x458f88)
        }

        labels.at(
          'exit' + i,
          blocked ? '×' : ['W', 'E'][i],
          x + (side - 9) / 2,
          h / 2,
          blocked ? '#ff886e' : '#bbfff1',
          0.5,
          13,
          true
        )
      }
    },

    draw(c, f) {
      const [a, b, d] = path
      const moving = f.paths.route && !f.shaking

      if (moving) {
        c.polyline(path, { color: ink.teal, width: 2.5 })
      }

      const flow = pulse(f)
      const u = flow < 0.25 ? flow * 4 : (flow - 0.25) / 0.75
      const from = flow < 0.25 ? a : b,
        to = flow < 0.25 ? b : d

      c.circle(a, 5, ink.white, { color: ink.teal, width: 2 })
      if (moving) {
        c.circle(
          p(from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u),
          3.6,
          ink.gold
        )
      }
    },

    gesture(q, f, w, h) {
      return tap(() => {
        const { rw, rh, rooms } = floorGeometry(w, h)
        const room = rooms.findIndex(
          (a) => q.x >= a.x && q.x <= a.x + rw && q.y >= a.y && q.y <= a.y + rh
        )

        if (room !== -1) {
          actions.select({ room })
        }
      })
    }
  }
}
