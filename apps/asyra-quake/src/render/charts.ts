import { type Plot, type Resources, line, ink, grid } from './plot'
import { clamp, point as p, start, end, stamp } from '../domain/district'
import { events } from '../domain/communications'
import { sampleIndex } from '../domain/response'
import { t } from '../i18n/text'

function scrubbing({ actions }: Resources, margin: number): Plot['gesture'] {
  return (a, f, w) => {
    const jump = (x: number) =>
      actions.seek(
        start + clamp((x - margin) / (w - 2 * margin), 0, 1) * (end - start)
      )

    jump(a.x)

    return {
      move: (b) => jump(b.x),

      end: (b) => jump(b.x),

      cancel: () => actions.seek(f.t)
    }
  }
}

export function timeline(res: Resources): Plot {
  const margin = 15

  const xAt = (time: number, w: number) =>
    margin + ((time - start) / (end - start)) * (w - margin * 2)

  return {
    key: (f) => f.choice.terminal,

    render(c, f, w, h) {
      const mid = h * 0.49

      line(c, margin, mid, w - margin, mid, 0x415364, 3)
      for (let i = 0; i <= 90; i++) {
        const x = margin + (i / 90) * (w - 2 * margin)

        line(c, x, mid + 6, x, mid + (i % 5 ? 9 : 13), 0x465869)
      }

      let last = -100

      for (const e of events) {
        if (!f.choice.terminal && e.terminal) {
          res.labels.at('e' + e.time, '', 0, 0)
          continue
        }

        const x = xAt(e.time, w)
        const marker = e.time === 5 ? ink.gold : ink.blue
        const color = e.time === 0 || e.time === 52 ? ink.red : marker

        c.polygon(
          [p(x, mid - 5), p(x + 5, mid), p(x, mid + 5), p(x - 5, mid)],
          color
        )
        const label =
          x - last > (w > 650 ? 58 : 88) && w - x > 24 && e.time !== 5

        res.labels.at(
          'e' + e.time,
          label ? t(e.label) : '',
          x,
          mid - 13,
          '#c4d7e4',
          x < 40 ? 0 : 0.5,
          10
        )
        if (label) {
          last = x
        }
      }

      for (let i = 0; i <= 4; i++) {
        res.labels.at(
          's' + i,
          stamp(start + (i * (end - start)) / 4),
          margin + (i * (w - 2 * margin)) / 4,
          h - 6,
          '#94aabb',
          [0, 0.5, 0.5, 0.5, 1][i],
          10
        )
      }
    },

    draw(c, f, w, h) {
      const x = xAt(f.t, w),
        mid = h * 0.49

      line(c, margin, mid, x, mid, ink.teal, 2)
      line(c, x, 4, x, h - 14, ink.white, 1.5)
      c.circle(p(x, mid), 5, ink.white, { color: ink.teal, width: 2 })
    },

    gesture: scrubbing(res, margin)
  }
}

export function responseChart(res: Resources): Plot {
  let ceiling = 1

  const x = (time: number, w: number) =>
    8 + ((time - start) / (end - start)) * (w - 16)

  return {
    key: (f) => f.choice.site,

    render(c, f, w, h) {
      grid(c, w, h)
      const pair = f.signals[f.choice.site]

      ceiling = Math.max(
        pair[0].envelope.at(-1) ?? 1,
        pair[1].envelope.at(-1) ?? 1
      )
      const mid = h / 2

      line(c, 4, mid, w - 4, mid, 0x4b6472)
      pair.forEach((series, index) => {
        const points = []
        const count = Math.max(w, 450)

        for (let i = 0; i < count; i++) {
          const t0 = start + (i / count) * (end - start),
            t1 = start + ((i + 1) / count) * (end - start)
          let high = -Infinity,
            low = Infinity

          for (let j = sampleIndex(t0); j <= sampleIndex(t1); j++) {
            high = Math.max(high, series.series[j])
            low = Math.min(low, series.series[j])
          }

          const px = x(t0, w)
          const y1 = mid - (high / ceiling) * mid * 0.83
          const y2 = mid - (low / ceiling) * mid * 0.83

          points.push(p(px, y1))
          if (y2 - y1 > 0.6) {
            points.push(p(px, y2))
          }
        }

        c.polyline(points, { color: index ? ink.teal : ink.gold, width: 1.25 })
      })
      for (const time of [0, 52]) {
        res.labels.at(
          'label' + time,
          t(time ? 'Aftershock' : 'Main shock'),
          x(time, w) + 4,
          11,
          '#c8d9e2',
          0,
          10
        )
      }
    },

    draw(c, f, w, h) {
      const px = x(f.t, w)

      c.polygon([p(px, 0), p(w, 0), p(w, h), p(px, h)], {
        color: 0x152330,
        alpha: 0.7
      })
      line(c, px, 0, px, h, ink.white)
      c.circle(
        p(px, h / 2 - (f.displacement / ceiling) * h * 0.415),
        3.5,
        ink.teal
      )
    },

    gesture: scrubbing(res, 8)
  }
}
