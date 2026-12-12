import { panes, type Pane } from './types'

export const active = (name: Pane, home: boolean) =>
  !home ||
  name === 'city' ||
  name === 'response' ||
  name === 'floor' ||
  name === 'time'

class WindowSample {
  count = 0

  last?: number

  intervals: number[] = []
}
export class Meter {
  private begin = 0

  private samples = new Map<Pane, WindowSample>()

  reset(at: number, home: boolean) {
    this.begin = at
    this.samples.clear()
    for (const name of panes) {
      if (active(name, home)) {
        this.samples.set(name, new WindowSample())
      }
    }
  }

  complete(key: Pane, at: number) {
    const s = this.samples.get(key)

    if (!s) {
      return
    }

    if (s.last !== undefined) {
      s.intervals.push(at - s.last)
    }

    s.count++
    s.last = at
  }

  read(now: number) {
    const elapsed = now - this.begin

    if (elapsed < 2000) {
      return undefined
    }

    this.begin = now

    return Array.from(this.samples, ([name, s]) => {
      const gaps = s.intervals.sort((a, b) => a - b)
      const row = {
        name,
        count: s.count,
        elapsed,
        end: now,
        fps: (1000 * s.count) / elapsed,
        max: gaps.at(-1) ?? 0,
        p95: gaps[Math.floor(gaps.length * 0.95)] ?? 0
      }

      s.count = 0
      gaps.length = 0

      return row
    })
  }
}
export type Stats = NonNullable<ReturnType<Meter['read']>>
