export const surfaces = [
  'map',
  'flight',
  'trace',
  'left',
  'right',
  'live'
] as const

export type SurfaceName = (typeof surfaces)[number]
export interface Reading extends Record<string, unknown> {
  key: SurfaceName
  fps: number
  p95: number
  peak: number
  count: number
  duration: number
  end: number
}

class WindowSample {
  private last?: number

  private intervals: number[] = []

  private peak = 0

  private count = 0

  complete(now: number) {
    if (this.last !== undefined) {
      const delta = now - this.last

      this.peak = Math.max(this.peak, delta)
      this.intervals.push(delta)
    }

    this.count++
    this.last = now
  }

  finish(key: SurfaceName, duration: number, end: number): Reading {
    const times = this.intervals.sort((a, b) => a - b)
    const result = {
      key,
      fps: (this.count * 1000) / duration,
      count: this.count,
      duration,
      end,
      p95: times[Math.floor(times.length * 0.95)] ?? 0,
      peak: this.peak
    }

    this.intervals.length = 0
    this.peak = 0
    this.count = 0

    return result
  }
}

export class FrameMeter {
  private start = 0

  private samples = new Map<SurfaceName, WindowSample>()

  private wall = false

  private compare = false

  reset(now: number, wall = this.wall, compare = this.compare) {
    this.compare = compare
    this.start = now
    this.wall = wall
    this.samples.clear()
    for (const key of surfaces) {
      if (!compare && key === 'live') {
        continue
      }

      if (!wall && (key === 'left' || key === 'right')) {
        continue
      }

      this.samples.set(key, new WindowSample())
    }
  }

  complete(key: SurfaceName, now: number) {
    this.samples.get(key)?.complete(now)
  }

  read(now: number) {
    const duration = now - this.start

    if (duration < 2000) {
      return
    }

    this.start = now

    return Array.from(this.samples, ([key, sample]) =>
      sample.finish(key, duration, now)
    )
  }
}
