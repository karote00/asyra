import { clamp, point, type Scenario } from './exercises'
import { extent } from './viewport'

export function randomSource(seed: number) {
  let state = seed

  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0

    return state / 4294967296
  }
}

export const river = (y: number) =>
  500 + 130 * Math.sin((y - 310) / 101) + 44 * Math.sin(y / 46)

export const breadth = (y: number) =>
  15 + 5 * Math.cos(y / 23) + 4 * Math.sin(y / 62)

export function hazard(id: Scenario) {
  if (id === 'fire') {
    return Array.from({ length: 80 }, (_, i) => {
      const a = (i * Math.PI) / 40
      const r =
        95 + 14 * Math.sin(5 * a) + 7 * Math.sin(11 * a) + 9 * Math.cos(3 * a)

      return point(
        680 + 1.34 * r * Math.cos(a),
        255 + r * Math.sin(a) + 30 * Math.cos(a)
      )
    })
  }

  const left = [],
    right = []

  for (let i = 0; i <= 100; i++) {
    const y = 110 + i * 5.1
    const width = Math.sin((i * Math.PI) / 100) ** 0.56

    left.push(
      point(
        river(y) - (65 + 14 * Math.sin(y / 15) + 5 * Math.cos(y / 6)) * width,
        y
      )
    )
    right.unshift(
      point(
        river(y) + (72 + 18 * Math.cos(y / 23) + 5 * Math.sin(y / 4)) * width,
        y
      )
    )
  }

  return [...left, ...right]
}

// Seeded gradient noise keeps the map and flight camera on the same heightfield.
function field(seed: number) {
  const random = randomSource(seed)
  const grid = Float32Array.from({ length: 256 * 256 }, () => random() * 2 - 1)

  const at = (x: number, y: number) => grid[(x & 255) + ((y & 255) << 8)]

  return (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y)
    const u = x - i,
      v = y - j
    const a = u * u * (3 - 2 * u),
      b = v * v * (3 - 2 * v)
    const p = at(i, j) * (1 - a) + at(i + 1, j) * a
    const q = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a

    return p * (1 - b) + q * b
  }
}

export function makeTerrain(id: Scenario) {
  const noise = field(id === 'fire' ? 48 : 73)
  const { width, height } = extent
  const elevations = new Float32Array(width * height)

  for (let y = 0; y < height; y++) {
    const channel = river(y),
      shore = breadth(y)

    for (let x = 0; x < width; x++) {
      const distance = Math.abs(x - channel) - shore

      if (distance <= 0) {
        continue
      }

      const warp = noise(x / 93, y / 93) * 19
      const ridge = Math.abs(
        noise((x + warp) / 157, y / 163) +
          0.44 * noise(x / 60, (y + warp) / 62) +
          0.16 * noise(x / 22, y / 22) +
          0.055 * noise(x / 9, y / 9)
      )
      const base = clamp(distance / 310, 0, 1)

      elevations[y * width + x] = base ** 1.5 * (26 + ridge * 85) + base * 12
    }
  }

  const sample = (x: number, y: number) =>
    elevations[
      clamp(Math.round(y), 0, height - 1) * width +
        clamp(Math.round(x), 0, width - 1)
    ]

  return { id, elevations, sample, perimeter: hazard(id) }
}

export type Terrain = ReturnType<typeof makeTerrain>
