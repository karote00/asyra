import { clamp, type Point } from './exercises'
import type { Terrain } from './terrain'
import { extent } from './viewport'

export const grid = { width: 128, height: 96, hz: 10 }
export const stations = grid.width * grid.height
export const weatherNames = { flood: 'Rainfall', fire: 'Air temperature' }

export interface WeatherSummary extends Record<string, unknown> {
  peak: number
  location: Point
  average: number
  time: number
}

// Synthetic measurements have their own sample rate. The displayed colors and
// summary always come from the same tick, including during backwards seeks.
export class WeatherGrid {
  private last = -1

  private readonly values = new Float64Array(stations)

  private readonly phases = new Float32Array(stations)

  private readonly bias = new Float32Array(stations)

  private readonly xwave = new Float32Array(grid.width)

  private summary?: WeatherSummary

  readonly pixels = new Uint8ClampedArray(stations * 4)

  constructor(private readonly terrain: Terrain) {
    for (let i = 0; i < stations; i++) {
      const x = i % grid.width,
        y = Math.floor(i / grid.width)
      const elevation = terrain.sample(
        ((x + 0.5) * extent.width) / grid.width,
        ((y + 0.5) * extent.height) / grid.height
      )

      this.bias[i] = clamp(elevation / 90, 0, 1)
      this.phases[i] = Math.sin(y / 12 + x / 23) + Math.cos(x / 10 - y / 17)
    }
  }

  at(site: Point, time: number) {
    if (this.summary?.time !== time) {
      return undefined
    }

    const x = clamp(
      Math.floor((site.x * grid.width) / extent.width),
      0,
      grid.width - 1
    )
    const y = clamp(
      Math.floor((site.y * grid.height) / extent.height),
      0,
      grid.height - 1
    )

    return this.values[y * grid.width + x]
  }

  sample(time: number) {
    const tick = Math.floor(time * grid.hz)

    if (tick === this.last && this.summary) {
      return this.summary
    }

    this.last = tick
    const t = tick / grid.hz
    const rain = this.terrain.id === 'flood'
    let peak = -Infinity,
      peakIndex = 0,
      total = 0

    for (let x = 0; x < grid.width; x++) {
      this.xwave[x] = Math.cos(x / 15 - t / 21)
    }

    for (let y = 0; y < grid.height; y++) {
      const wave = Math.sin(y / 16 + t / 13)

      for (let x = 0; x < grid.width; x++) {
        const i = y * grid.width + x
        const intensity = clamp(
          0.34 +
            (wave + this.xwave[x]) * 0.19 +
            this.phases[i] * 0.11 -
            this.bias[i] * 0.19,
          0,
          1
        )
        const value = rain ? intensity * 45 : 19 + intensity * 24

        total += value
        this.values[i] = value
        if (value > peak) {
          peak = value
          peakIndex = i
        }

        const idx = 4 * i

        this.pixels[idx] = rain ? 48 + intensity * 20 : 255
        this.pixels[idx + 1] = rain
          ? 100 + intensity * 150
          : 215 - intensity * 114
        this.pixels[idx + 2] = rain ? 250 : 45
        this.pixels[idx + 3] = intensity * 155
      }
    }

    const location = {
      x: (((peakIndex % grid.width) + 0.5) * extent.width) / grid.width,
      y:
        ((Math.floor(peakIndex / grid.width) + 0.5) * extent.height) /
        grid.height
    }

    this.summary = { peak, location, average: total / stations, time: t }

    return this.summary
  }
}
