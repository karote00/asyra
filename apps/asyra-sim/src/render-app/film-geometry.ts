import type { Grid } from '../analysis/pattern/mask'

export interface Layer {
  positions: number[]
  indices: number[]
}

export function quad(
  batch: Layer,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  dx: number,
  dy: number,
  dz: number
) {
  const n = batch.positions.length / 3

  batch.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz)
  batch.indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
}

// Emit only the exposed parts of this interval. A suspended column can
// expose a wall both above and below a neighboring film.
function wall(
  batch: Layer,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  low: number,
  high: number,
  otherLow: number,
  otherHigh: number
) {
  if (otherHigh <= low || otherLow >= high) {
    quad(batch, ax, low, az, bx, low, bz, bx, high, bz, ax, high, az)

    return
  }

  if (otherLow > low) {
    quad(batch, ax, low, az, bx, low, bz, bx, otherLow, bz, ax, otherLow, az)
  }

  if (otherHigh < high) {
    quad(
      batch,
      ax,
      otherHigh,
      az,
      bx,
      otherHigh,
      bz,
      bx,
      high,
      bz,
      ax,
      high,
      az
    )
  }
}

export function filmGeometry(
  { columns, pitch }: Grid,
  rows: number,
  base: number,
  heights: Float64Array,
  shade: (i: number) => number,
  bottom?: Float64Array
) {
  const supported = new Map<number, Layer>()
  const suspended = new Map<number, Layer>()

  for (let row = 0; row < rows; row++) {
    const z = row * pitch - 2,
      z1 = z + pitch

    for (let x = 0; x < columns;) {
      const i = row * columns + x
      const h = heights[i]

      if (h <= 0) {
        x++
        continue
      }

      const lift = bottom?.[i] ?? 0
      const color = shade(i)
      let end = x + 1

      while (
        end < columns &&
        heights[row * columns + end] === h &&
        (bottom?.[row * columns + end] ?? 0) === lift &&
        shade(row * columns + end) === color
      ) {
        end++
      }

      const batches = lift > 0 ? suspended : supported
      let b = batches.get(color)

      if (!b) {
        b = { positions: [], indices: [] }
        batches.set(color, b)
      }

      const l = x * pitch - 4,
        r = end * pitch - 4
      const low = base + lift,
        high = low + h

      quad(b, l, high, z, l, high, z1, r, high, z1, r, high, z)
      if (lift > 0) {
        quad(b, l, low, z, r, low, z, r, low, z1, l, low, z1)
      }

      const edge = (
        j: number,
        ax: number,
        az: number,
        bx: number,
        bz: number
      ) => {
        const neighbor = base + (bottom?.[j] ?? 0)

        wall(
          b,
          ax,
          az,
          bx,
          bz,
          low,
          high,
          neighbor,
          neighbor + (j < 0 ? 0 : heights[j])
        )
      }

      edge(x === 0 ? -1 : i - 1, l, z, l, z1)
      edge(end === columns ? -1 : row * columns + end, r, z1, r, z)

      for (let c = x; c < end; c++) {
        const j = row * columns + c,
          a = c * pitch - 4,
          d = a + pitch

        edge(row === 0 ? -1 : j - columns, d, z, a, z)
        edge(row === rows - 1 ? -1 : j + columns, a, z1, d, z1)
      }

      x = end
    }
  }

  return { supported, suspended }
}

// The substrate owns the bottom contact plane. Only the free surface
// and the perimeter of the liquid are visible in a volume inspection.
export function liquidSurface(width: number, depth: number, height: number) {
  const layer: Layer = { positions: [], indices: [] }
  const x = width / 2,
    z = depth / 2
  const corners = [
    [-x, z],
    [x, z],
    [x, -z],
    [-x, -z]
  ]

  quad(layer, -x, height, -z, -x, height, z, x, height, z, x, height, -z)
  for (let i = 0; i < corners.length; i++) {
    const [a, b] = corners[i]
    const [c, d] = corners[(i + 1) % corners.length]

    quad(layer, a, 0, b, c, 0, d, c, height, d, a, height, b)
  }

  return { kind: 'triangles' as const, ...layer }
}
