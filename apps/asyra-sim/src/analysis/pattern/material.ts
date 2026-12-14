import {
  oxideRemaining,
  waferTravelField,
  waferSites,
  type WaferSubstrate
} from '../wafer/process'
import type { Grid, Point } from './mask'

// Distance to closed square cells, in half-pitches. First minimize along
// each row. A site on a row edge can use either adjacent row's interval.
export function openingDistance(
  layout: Grid,
  arrival: Float64Array,
  development: number
) {
  const { columns, rows, size, pitch } = layout
  const distance = new Float64Array(size)

  for (let y = 0; y < rows; y++) {
    const start = y * columns
    let edge = -Infinity

    for (let x = 0; x < columns; x++) {
      if (arrival[start + x] <= development) {
        edge = 2 * x + 1
      }

      distance[start + x] = Math.max(0, 2 * x - edge)
    }

    edge = Infinity
    for (let x = columns - 1; x >= 0; x--) {
      if (arrival[start + x] <= development) {
        edge = 2 * x - 1
      }

      distance[start + x] =
        Math.min(distance[start + x], Math.max(0, edge - 2 * x)) ** 2
    }
  }

  // At fixed X the squared distance is the lower envelope of parabolas
  // cost[q]+(y-q)^2. Each candidate enters and leaves the hull at most once.
  const cost = new Float64Array(2 * rows + 1)
  const hull = new Int32Array(cost.length)
  const starts = new Float64Array(cost.length)

  for (let x = 0; x < columns; x++) {
    let count = 0

    for (let q = 0; q <= 2 * rows; q++) {
      const row = Math.floor(q / 2)
      const current = row < rows ? distance[row * columns + x] : Infinity

      cost[q] =
        q % 2 || row === 0
          ? current
          : Math.min(current, distance[(row - 1) * columns + x])
      if (!Number.isFinite(cost[q])) {
        continue
      }

      let begin = -Infinity

      while (count) {
        const previous = hull[count - 1]
        const intersection =
          (cost[q] - cost[previous]) / (2 * (q - previous)) + (q + previous) / 2

        if (intersection > starts[count - 1]) {
          begin = intersection
          break
        }

        count--
      }

      starts[count] = begin
      hull[count++] = q
    }

    if (count === 0) {
      continue
    }

    let active = 0

    for (let y = 0; y < rows; y++) {
      const center = 2 * y + 1

      while (active + 1 < count && starts[active + 1] <= center) {
        active++
      }

      const q = hull[active]

      distance[y * columns + x] =
        (Math.sqrt(cost[q] + (center - q) ** 2) * pitch) / 2
    }
  }

  return distance
}

export function rateEnvelope(
  substrate: WaferSubstrate,
  variation: number,
  rate?: (x: number, y: number) => number
) {
  const sites = rate
    ? waferSites(substrate).map((s) => ({ ...s, travelNm: rate(s.x, s.y) }))
    : waferTravelField({ ...substrate, seconds: 60 })

  if (!sites.length) {
    throw Error('No complete printable dies')
  }

  let slowest = Infinity,
    fastest = 0

  for (const site of sites) {
    slowest = Math.min(slowest, site.travelNm)
    fastest = Math.max(fastest, site.travelNm)
  }

  return {
    sites,
    minRate: slowest * (1 - variation / 100),
    maxRate: fastest * (1 + variation / 100)
  }
}

export function probeIndex(layout: Grid, probe: Point) {
  const col = Math.floor(probe.x / layout.pitch + layout.columns / 2)
  const row = Math.floor(probe.y / layout.pitch + layout.rows / 2)

  return row * layout.columns + col
}

// Sample the connected silicon interval containing the user's probe.
// Null identifies an off-field edge. Zero means the probe is still covered.
export function siliconWidth(
  layout: Grid,
  distance: Float64Array,
  index: number,
  oxideNm: number,
  travelNm: number
) {
  const cleared = (i: number) =>
    oxideRemaining(oxideNm, travelNm, distance[i]) === 0

  return connectedWidth(layout, index, cleared)
}

export function connectedWidth(
  layout: Grid,
  index: number,
  cleared: (i: number) => boolean
) {
  if (!cleared(index)) {
    return 0
  }

  const start = index - (index % layout.columns)
  const end = start + layout.columns - 1
  let left = index,
    right = index

  while (left > start && cleared(left - 1)) {
    left--
  }

  while (right < end && cleared(right + 1)) {
    right++
  }

  if (left === start || right === end) {
    return null
  }

  return (right - left + 1) * layout.pitch
}
