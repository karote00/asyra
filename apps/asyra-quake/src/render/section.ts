import {
  type Plot,
  type Resources,
  line,
  ink,
  tap,
  grid,
  rect,
  pulse
} from './plot'
import {
  clamp,
  point as p,
  sites,
  shift,
  height,
  tones,
  levelLoss
} from '../domain/district'
import { t } from '../i18n/text'

const screen = (x: number, w: number) => 10 + ((x + 305) / 555) * (w - 20)

export function section({ actions, labels, invalidate }: Resources): Plot {
  let cursor: number | undefined

  const altitude = (v: number, h: number) => h * 0.64 - (v * h) / 88

  return {
    key: (f) => [f.choice.site, f.stage, f.choice.retrofit].join('-'),

    render(c, f, w, h) {
      grid(c, w, h, 10, 4)

      const profile = (stage: number) =>
        Array.from({ length: 200 }, (_, i) => {
          const x = (i / 199) * 555 - 305,
            y = f.building.y

          return p(screen(x, w), altitude(height(x, y) + shift(x, y, stage), h))
        })

      const now = profile(f.stage)

      c.polygon([p(10, h - 5), ...now, p(w - 10, h - 5)], 0x284454)
      c.polyline(profile(0), { color: ink.gold, width: 1.3 })
      c.polyline(now, { color: ink.teal, width: 2 })
      sites.forEach((s, i) => {
        const x = screen(s.x, w)
        const show = s.y === f.building.y
        const y = altitude(height(s.x, s.y) + shift(s.x, s.y, f.stage), h)
        const levelH = h * 0.041 * (1 - levelLoss[f.conditions[i]])

        if (show) {
          for (let j = 1; j <= s.levels; j++) {
            rect(
              c,
              x - 12,
              y - levelH * j,
              24,
              Math.max(0.7, levelH - 1),
              i === f.choice.site ? tones[f.conditions[i]] : 0x7e97a7
            )
          }
        }

        labels.at(
          'id' + i,
          show ? s.id : '',
          x,
          y - levelH * s.levels - 10,
          '#dff7ff'
        )
      })
      labels.at(
        'legend',
        t('Height exaggerated'),
        w - 8,
        h - 12,
        '#b8cbd8',
        1,
        10
      )
    },

    draw(c, f, w, h) {
      const px = cursor ?? screen(f.building.x, w)
      const x = ((px - 10) / (w - 20)) * 555 - 305
      const delta = shift(x, f.building.y, f.stage)
      const y = altitude(height(x, f.building.y) + delta, h)

      line(c, px, 5, px, h - 8, ink.blue)
      c.circle(p(px, y), 3 + pulse(f) * 1.5, ink.white)
      if (cursor !== undefined) {
        labels.at(
          'offset',
          'Δ ' + delta.toFixed(1) + ' m',
          clamp(px, 41, w - 41),
          h - 14,
          '#f7d291',
          0.5,
          11,
          true
        )
      } else {
        labels.at('offset', '', 0, 0)
      }
    },

    gesture(a, f, w) {
      const i = sites.findIndex(
        (s) => s.y === f.building.y && Math.abs(screen(s.x, w) - a.x) < 14
      )

      if (i !== -1) {
        return tap(() => {
          cursor = undefined
          actions.select({ site: i })
        })
      }

      const move = (q: { x: number }) => {
        cursor = clamp(q.x, 10, w - 10)
        invalidate()
      }

      return {
        move,
        end: move,

        cancel() {
          cursor = undefined
          invalidate()
        }
      }
    }
  }
}
