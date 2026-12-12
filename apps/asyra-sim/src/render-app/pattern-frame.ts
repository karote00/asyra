import { filmGeometry, liquidSurface, quad, type Layer } from './film-geometry'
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

type Mesh = SpatialFrame['meshes'][number]
export const colors = {
  resist: 0xe8ac58,
  exposed: 0xf07540,
  oxide: 0x70cad2,
  silicon: 0x425677,
  bath: 0x579fdf,
  solvent: 0xa78bfa,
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

function film(
  id: string,
  detail: Inspection,
  rows: number,
  base: number,
  heights: Float64Array,
  shade: (i: number) => number,
  opacity = 1,
  bottom?: Float64Array,
  overhangOpacity = opacity
) {
  const { supported, suspended } = filmGeometry(
    detail.layout,
    rows,
    base,
    heights,
    shade,
    bottom
  )
  const result: Mesh[] = []

  for (const [color, data] of supported) {
    result.push(
      mesh(
        id + '-' + color,
        { kind: 'triangles', ...data },
        [0, 0, 0],
        color,
        opacity
      )
    )
  }

  for (const [color, data] of suspended) {
    result.push(
      mesh(
        id + '-overhang-' + color,
        { kind: 'triangles', ...data },
        [0, 0, 0],
        color,
        overhangOpacity
      )
    )
  }

  return result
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
  progress?: import('../analysis/program/sequence').Progress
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
  const bathSurface = readSpatialShape(
    liquidSurface(field.width + 0.04, depth + 0.04, base + 1.02)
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
    resistHeights = new Float64Array(n),
    resistBottom = new Float64Array(n)
  let oxide: Mesh[] = [],
    resist: Mesh[] = []
  let lastTravel = -1,
    lastExposure = -1,
    lastDevelopment = -1,
    lastCoat = -1,
    lastStrip = -1

  return ({
    stage,
    fraction,
    site,
    liquid,
    progress
  }: Omit<ProcessFrame, 'cut'>) => {
    const state = sampleStage(detail, stage, fraction, site, progress)
    const strip = progress?.strip ?? (stage === 'Strip' ? fraction : 0)
    const coat = progress?.coat ?? 1

    const changedOxide = lastTravel !== state.travel

    if (changedOxide) {
      for (let i = 0; i < n; i++) {
        oxideHeights[i] = state.oxideNm(i) / 1000
      }

      oxide = film('oxide', detail, rows, 0, oxideHeights, () => colors.oxide)
      lastTravel = state.travel
    }

    const changedResist =
      lastCoat !== coat ||
      lastDevelopment !== state.development ||
      lastStrip !== strip ||
      (strip > 0 && changedOxide)

    if (changedResist || lastExposure !== state.exposure) {
      if (changedResist) {
        state.fillResist(resistHeights, resistBottom, oxideHeights)
      }

      // Only soften the final thin film. Overhangs lose material on
      // both faces, so their remaining thickness falls twice as fast.
      resist = film(
        'resist',
        detail,
        rows,
        base,
        resistHeights,
        (i) => (state.conversionAt(i) > 0.5 ? colors.exposed : colors.resist),
        remainingOpacity(strip, 0.5, 1),
        resistBottom,
        remainingOpacity(2 * strip, 0.5, 1)
      )
      lastExposure = state.exposure
      lastDevelopment = state.development
      lastCoat = coat
      lastStrip = strip
    }

    const result = [silicon, ...oxide, ...resist]

    if (stage === 'Expose') {
      result.push(...mask)
    }

    const stripping = stage === 'Strip' && fraction > 0 && fraction < 1

    if (liquid && (stage === 'Wet etch' || stage === 'Rinse' || stripping)) {
      // The tint indicates which bath is present, independently of its action.
      let amount = stage === 'Rinse' ? 1 - fraction : 1

      if (stripping) {
        amount = 1 - remainingOpacity(Math.min(fraction, 1 - fraction), 0, 0.12)
      }

      result.push(
        mesh(
          stripping ? 'strip-solvent' : 'solution',
          bathSurface,
          [0, 0, center],
          stripping ? colors.solvent : colors.bath,
          0.14 * amount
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
