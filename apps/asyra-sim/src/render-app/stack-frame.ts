import type { Inspection } from '../analysis/pattern/sample'
import { optics } from '../analysis/lithography/model'
import { remainingOpacity } from '../presentation/remaining-opacity'
import { box, colors, film, mesh, type Mesh } from './pattern-geometry'
import { liquidSurface } from './film-geometry'
import type { ProcessFrame } from './pattern-frame'

const shade = { Nitride: 0xb6a2ec, Glass: 0x77d6a4 }

export function createStackProjection(detail: Inspection, rows: number) {
  const contact = detail.contact

  if (!contact) {
    throw Error('Expected a contact study')
  }

  const { columns, pitch } = detail.layout
  const size = columns * rows
  const depth = rows * pitch
  const center = depth / 2 - 2
  const heights = new Float64Array(size)
  const base = new Float64Array(size)
  let previous = ''
  let solids: Mesh[] = []
  let mask: Mesh[] = []
  let lastMask: Uint8Array | undefined

  return ({ stack: s, stage, fraction, liquid }: Omit<ProcessFrame, 'cut'>) => {
    if (!s) {
      throw Error('Expected a stack sample')
    }

    const floor = s.oxide.siliconNm / 1000
    const key = [
      floor,
      s.oxide.thickness,
      s.firstTravel,
      s.deposition,
      s.second ? s.travel : 0
    ].join()

    if (key !== previous) {
      previous = key
      const bottom =
        (detail.source.substrate.oxideNm / 1000) *
          contact.design.stack.consumedFraction +
        0.48

      solids = [
        box(
          'silicon',
          [8, bottom + floor, depth],
          [0, (floor - bottom) / 2, center],
          colors.silicon
        )
      ]
      for (let i = 0; i < size; i++) {
        heights[i] = s.oxideNm(i) / 1000
      }

      solids.push(
        ...film('oxide', detail, rows, floor, heights, () => colors.oxide)
      )
      base.set(heights)
      if (s.second) {
        s.films.layers.forEach((f, k) => {
          for (let i = 0; i < size; i++) {
            heights[i] = s.layerNm(i, k) / 1000
          }

          solids.push(
            ...film(
              'deposit-' + k,
              detail,
              rows,
              floor,
              heights,
              () => shade[f.material],
              1,
              base
            )
          )
          for (let i = 0; i < size; i++) {
            base[i] += heights[i]
          }
        })
      }
    }

    const output = solids.slice()
    const top = s.surfaceNm / 1000 + optics.thickness

    if (!s.growing) {
      for (let i = 0; i < size; i++) {
        heights[i] = s.resistUm(i)
        base[i] = s.resistBottomUm(i)
      }

      const strip = stage === 'Strip' ? fraction : 0

      output.push(
        ...film(
          'resist',
          detail,
          rows,
          floor,
          heights,
          (i) => (s.conversionAt(i) > 0.5 ? colors.exposed : colors.resist),
          remainingOpacity(strip, 0.5, 1),
          base
        )
      )
    }

    if (stage === 'Expose') {
      if (lastMask !== s.pass.mask) {
        lastMask = s.pass.mask
        mask = film(
          'mask',
          detail,
          rows,
          top,
          Float64Array.from(lastMask, (v) => (v ? 0 : 0.045)),
          () => 0x344555,
          0.48
        )
      }

      output.push(...mask)
    }

    const stripping = stage === 'Strip' && fraction > 0 && fraction < 1

    if (
      liquid &&
      (stripping || (!s.second && (stage === 'Wet etch' || stage === 'Rinse')))
    ) {
      const bath = stage === 'Rinse' ? 1 - fraction : 1
      const amount = stripping
        ? Math.min(1, fraction * 8, (1 - fraction) * 8)
        : bath

      output.push(
        mesh(
          'solution',
          liquidSurface(8.04, depth + 0.04, top + 0.25 - floor),
          [0, floor, center],
          stripping ? colors.solvent : colors.bath,
          0.14 * amount
        )
      )
    }

    return output
  }
}
