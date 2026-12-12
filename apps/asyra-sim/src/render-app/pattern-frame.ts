import { field } from '../analysis/pattern/mask'
import { remainingOpacity } from '../presentation/remaining-opacity'
import type { SpatialFrame, SpatialCamera } from './spatial-layer'
import {
  readSpatialShape,
  type SpatialVector,
  type SpatialShape
} from '../engine/spatial-contract'
import { optics, type OpticalHead } from '../analysis/lithography/model'
import {
  sampleStage,
  type Inspection,
  type Stage
} from '../analysis/pattern/sample'
import { probeIndex } from '../analysis/pattern/material'

interface Layer {
  positions: number[]
  indices: number[]
}
type Mesh = SpatialFrame['meshes'][number]
export const colors = {
  resist: 0xe8ac58,
  exposed: 0xf07540,
  oxide: 0x70cad2,
  silicon: 0x425677,
  bath: 0x579fdf,
  headA: 0x919fff,
  headB: 0xffc575
}

export const emitterId = (index: number) => 'pattern:head-' + index

export const surface = (detail: Inspection) =>
  detail.source.substrate.oxideNm / 1000 + optics.thickness

function mesh(
  id: string,
  shape: SpatialShape,
  position: SpatialVector,
  color: number,
  opacity = 1,
  angle = 0,
  selectable = false
): Mesh {
  return {
    id,
    visible: true,
    descriptor: {
      kind: 'mesh',
      shape: readSpatialShape(shape),
      position,
      color,
      opacity,
      selectable,
      wireframe: false,
      rotation: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)]
    }
  }
}

function box(
  id: string,
  size: SpatialVector,
  position: SpatialVector,
  color: number,
  opacity = 1,
  angle = 0,
  pick = false
) {
  return mesh(id, { kind: 'box', size }, position, color, opacity, angle, pick)
}

// Each column has a horizontal face and only the exposed part of each
// step wall. Equal adjacent spans share a single top face.
function quad(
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

function film(
  id: string,
  detail: Inspection,
  rows: number,
  base: number,
  heights: Float64Array,
  shade: (i: number) => number,
  opacity = 1
) {
  const { columns, pitch } = detail.layout
  const batches = new Map<number, Layer>()

  for (let row = 0; row < rows; row++) {
    const z = row * pitch - 2,
      z1 = z + pitch

    for (let x = 0; x < columns;) {
      const i = row * columns + x,
        h = heights[i]

      if (h <= 0) {
        x++
        continue
      }

      const color = shade(i)
      let end = x + 1

      while (
        end < columns &&
        heights[row * columns + end] === h &&
        shade(row * columns + end) === color
      ) {
        end++
      }

      const b = batches.get(color) ?? { positions: [], indices: [] }

      batches.set(color, b)
      const l = x * pitch - 4,
        r = end * pitch - 4,
        y = base + h

      quad(b, l, y, z, l, y, z1, r, y, z1, r, y, z)
      const left = x === 0 ? 0 : heights[i - 1]
      const right = end === columns ? 0 : heights[row * columns + end]

      if (left < h) {
        quad(b, l, base + left, z, l, base + left, z1, l, y, z1, l, y, z)
      }

      if (right < h) {
        quad(b, r, base + right, z1, r, base + right, z, r, y, z, r, y, z1)
      }

      for (let c = x; c < end; c++) {
        const j = row * columns + c,
          a = c * pitch - 4,
          d = a + pitch
        const back = row === 0 ? 0 : heights[j - columns],
          front = row === rows - 1 ? 0 : heights[j + columns]

        if (back < h) {
          quad(b, d, base + back, z, a, base + back, z, a, y, z, d, y, z)
        }

        if (front < h) {
          quad(b, a, base + front, z1, d, base + front, z1, d, y, z1, a, y, z1)
        }
      }

      x = end
    }
  }

  return Array.from(batches, ([color, data]) =>
    mesh(
      id + '-' + color,
      { kind: 'triangles', ...data },
      [0, 0, 0],
      color,
      opacity
    )
  )
}

function visibleRows({ layout, source }: Inspection, cut: boolean) {
  return cut
    ? Math.floor(probeIndex(layout, source.probe) / layout.columns) + 1
    : layout.rows
}

export function emitters(
  detail: Inspection,
  heads: readonly OpticalHead[],
  cut: boolean
) {
  const output: Mesh[] = []
  const top = surface(detail)
  const halfWidth = field.width / 2
  const back = -field.height / 2
  const front = back + visibleRows(detail, cut) * detail.layout.pitch
  const lensFront = (0.4 * front) / -back

  heads.forEach((head, i) => {
    const color = i ? colors.headB : colors.headA
    const dx = head.height * Math.sin(head.angle)
    const angle = Math.atan2(dx, head.height)
    const y = top + head.height

    output.push(
      box(emitterId(i), [0.6, 0.87, 0.9], [head.x, y, 0], color, 1, angle, true)
    )
    output.push(
      box(
        'lens-' + i,
        [0.49, 0.13, 0.82],
        [head.x + Math.sin(angle) * 0.48, y - Math.cos(angle) * 0.48, 0],
        0xe4f5ff,
        1,
        angle
      )
    )
    if (head.irradiance > 0) {
      // Envelope markers are visual guides. Conversion uses the full field.
      const length = Math.hypot(dx, head.height)
      const position: SpatialVector = [
        head.x + dx / 2,
        top + head.height / 2,
        0
      ]
      // The guide spans the nominal Gaussian waist at the mask, with a
      // brighter inner band. The line extends across the full Y field.
      const landing = head.x + dx
      const start = head.x + Math.sin(angle) * 0.5
      const high = y - Math.cos(angle) * 0.5

      for (const factor of [1, 0.5]) {
        // Clip the same bundle of rays at the lens and the mask. This
        // changes the illustration only, never the incident dose.
        const a = Math.max(-halfWidth, landing - optics.waist * factor)
        const b = Math.min(halfWidth, landing + optics.waist * factor)

        if (a >= b) {
          continue
        }

        const l = start + ((a - landing) * 0.23) / optics.waist
        const r = start + ((b - landing) * 0.23) / optics.waist
        const beam: Layer = { positions: [], indices: [] }

        quad(
          beam,
          l,
          high,
          lensFront,
          a,
          top,
          front,
          b,
          top,
          front,
          r,
          high,
          lensFront
        )
        quad(beam, r, high, -0.4, b, top, back, a, top, back, l, high, -0.4)
        quad(
          beam,
          l,
          high,
          -0.4,
          a,
          top,
          back,
          a,
          top,
          front,
          l,
          high,
          lensFront
        )
        quad(
          beam,
          r,
          high,
          lensFront,
          b,
          top,
          front,
          b,
          top,
          back,
          r,
          high,
          -0.4
        )
        output.push(
          mesh(
            'light-' + i + '-' + factor,
            { kind: 'triangles', ...beam },
            [0, 0, 0],
            color,
            0.1 * Math.sqrt(head.irradiance / 4)
          )
        )
      }

      if (front >= 0 && Math.abs(landing) <= halfWidth) {
        output.push(
          box('axis-' + i, [0.024, length, 0.024], position, color, 0.86, angle)
        )
      }
    }
  })

  return output
}

export interface ProcessFrame {
  stage: Stage
  fraction: number
  site: number
  cut: boolean
  liquid: boolean
}

// Keep only one projection per specimen and cut plane. Reuse static films
// across time, and rebuild a layer only when its physical state changes.
export function createPatternProjection(detail: Inspection, cut: boolean) {
  const { source, layout } = detail
  const rows = visibleRows(detail, cut)
  const depth = rows * layout.pitch,
    center = depth / 2 - 2

  const n = rows * layout.columns,
    base = source.substrate.oxideNm / 1000
  const silicon = box(
    'silicon',
    [8, 0.48, depth],
    [0, -0.24, center],
    colors.silicon
  )
  const maskHeights = Float64Array.from(detail.mask, (v) => (v ? 0 : 0.045))
  const mask = film(
    'mask',
    detail,
    rows,
    surface(detail),
    maskHeights,
    () => 0x344555,
    0.48
  )
  const oxideHeights = new Float64Array(n),
    resistHeights = new Float64Array(n)
  let oxide: Mesh[] = [],
    resist: Mesh[] = []
  let lastTravel = -1,
    lastExposure = -1,
    lastDevelopment = -1,
    lastStrip = -1

  return ({ stage, fraction, site, liquid }: Omit<ProcessFrame, 'cut'>) => {
    const state = sampleStage(detail, stage, fraction, site)
    const strip = stage === 'Strip' ? fraction : 0

    if (lastTravel !== state.travel) {
      for (let i = 0; i < n; i++) {
        oxideHeights[i] = state.oxideNm(i) / 1000
      }

      oxide = film('oxide', detail, rows, 0, oxideHeights, () => colors.oxide)
      lastTravel = state.travel
    }

    if (
      lastExposure !== state.exposure ||
      lastDevelopment !== state.development ||
      lastStrip !== strip
    ) {
      if (lastDevelopment !== state.development || lastStrip !== strip) {
        for (let i = 0; i < n; i++) {
          resistHeights[i] = state.resistUm(i)
        }
      }

      resist = film(
        'resist',
        detail,
        rows,
        base,
        resistHeights,
        (i) => (state.conversionAt(i) > 0.5 ? colors.exposed : colors.resist),
        remainingOpacity(strip, 0, 1)
      )
      lastExposure = state.exposure
      lastDevelopment = state.development
      lastStrip = strip
    }

    const result = [silicon, ...oxide, ...resist]

    if (stage === 'Expose') {
      result.push(...mask)
    }

    if (liquid && (stage === 'Wet etch' || stage === 'Rinse')) {
      result.push(
        box(
          'solution',
          [8.04, base + 1.02, depth + 0.04],
          [0, (base + 1.02) / 2, center],
          colors.bath,
          0.14 * (stage === 'Rinse' ? 1 - fraction : 1)
        )
      )
    }

    return result
  }
}

export function processCamera(
  detail: Inspection,
  overview: boolean
): SpatialCamera {
  const y = overview
    ? (surface(detail) +
        Math.max(...detail.recipe.source.heads.map((h) => h.height))) /
      2
    : surface(detail) / 2
  const d = overview ? Math.max(14, 3.3 * y) : 9

  return {
    kind: 'camera',
    position: [0.36 * d, y + (overview ? 0.33 : 0.68) * d, d],
    target: [0, y, 0],
    fov: 43,
    near: 0.02,
    far: 200
  }
}
