import { type Plot, type Resources, line, ink, tap, rect, pulse } from './plot'
import { point as p } from '../domain/district'
import { t } from '../i18n/text'

export function relay({ actions, labels }: Resources): Plot {
  function nodes(w: number, h: number) {
    return [
      p(w * 0.13, h * 0.67),
      p(w * 0.35, h * 0.35),
      p(w * 0.62, h * 0.35),
      p(w * 0.87, h * 0.67)
    ]
  }

  return {
    key: (f) => f.network.state,

    render(c, f, w, h) {
      const a = nodes(w, h)
      const direct = f.network.ground
      const linked = f.network.linked
      const text = ['Local', 'Satellite', 'Terminal', 'Station']

      c.polyline(a, { color: linked ? ink.blue : ink.line, width: 1.7 })
      c.line(a[0], a[3], { color: direct ? ink.teal : ink.line, width: 1.5 })
      if (!direct) {
        const mid = w / 2,
          y = a[0].y

        line(c, mid - 4, y - 4, mid + 4, y + 4, ink.red, 2)
        line(c, mid - 4, y + 4, mid + 4, y - 4, ink.red, 2)
      }

      a.forEach(({ x, y }, i) => {
        const active = i === 0 || linked || (i === 3 && direct)
        const color = active ? ink.teal : ink.line

        c.circle(p(x, y), 12, ink.dark, { color, width: 1.5 })
        if (i === 1) {
          for (const sign of [-1, 1]) {
            rect(c, x + sign * 7 - 3, y - 3, 6, 6, ink.blue)
          }

          rect(c, x - 2, y - 4, 4, 8, ink.white)
        } else {
          for (let j = 0; j < 3; j++) {
            line(
              c,
              x - 4 + j * 4,
              y + 4,
              x - 4 + j * 4,
              y + 1 - j * 3,
              active ? ink.teal : ink.white,
              2
            )
          }
        }

        labels.at(
          'node' + i,
          t(text[i]),
          x,
          y + (i === 1 || i === 2 ? -22 : 22),
          '#cce0eb'
        )
      })
    },

    draw(c, f, w, h) {
      const a = nodes(w, h)
      const path = f.network.ground ? [a[0], a[3]] : a

      if (f.network.ground || f.network.linked) {
        const phase = pulse(f) * (path.length - 1)
        const i = Math.floor(phase),
          u = phase - i
        const before = path[i],
          after = path[i + 1]

        c.circle(
          p(
            before.x + (after.x - before.x) * u,
            before.y + (after.y - before.y) * u
          ),
          3.8,
          ink.teal
        )
      } else {
        c.circle(
          a[0],
          13 + pulse(f) * 7,
          { color: ink.red, alpha: 0.1 },
          { color: ink.gold, width: 1 }
        )
      }
    },

    gesture(q, f) {
      return tap(() => actions.select({ terminal: !f.choice.terminal }))
    }
  }
}
