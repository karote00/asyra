import type { Member } from '../domain/member.js'
import { notchedSection } from '../geometry/notched-prism.js'
import type { Point } from '../geometry/solids.js'
import { member, beam } from './members.js'

/** Editable curtain-wall framing follows the same recessed section as its envelope. */
export function steppedFacade(
  out: Member[],
  name: string,
  y: number,
  height: number,
  bottom: number,
  top: number,
  levels: readonly number[],
  role = 'envelope'
): void {
  const glass = 0x527e82,
    frame = 0x93aaa7,
    recess = 0x355c62
  const cornerRatio = 0.045

  out.push(
    member(
      name,
      role,
      {
        kind: 'notched-prism',
        width: bottom,
        depth: bottom,
        height,
        topWidth: top,
        topDepth: top,
        cornerRatio
      },
      [0, y, 0],
      glass
    )
  )
  const profile = notchedSection(cornerRatio)

  profile.forEach(([x, z], edge) => {
    const [u, v] = profile[(edge + 1) % profile.length]
    const length = Math.hypot(u - x, v - z)
    const nx = (v - z) / length,
      nz = -(u - x) / length

    const point = (ratio: number, level: number, offset: number): Point => {
      const width = bottom + ((top - bottom) * (level - y)) / height

      return [
        (x + (u - x) * ratio) * width + nx * offset,
        level,
        (z + (v - z) * ratio) * width + nz * offset
      ]
    }

    const bays = edge % 5 === 0 ? 28 : 1

    for (let column = 0; column < bays; column++) {
      out.push(
        beam(
          `${name} - edge ${edge + 1} mullion ${column + 1}`,
          point(column / bays, y, 0.08),
          point(column / bays, y + height, 0.08),
          column % 7 === 0 ? 0.18 : 0.085,
          0.14,
          frame,
          'mullion'
        )
      )
    }

    levels.forEach((level, index) => {
      const next = levels[index + 1] ?? y + height

      for (let division = 0; division < 3; division++) {
        const station = level + ((next - level) * division) / 3

        if (station < y || station >= y + height - 0.01) {
          continue
        }

        out.push(
          beam(
            `${name} - edge ${edge + 1} level ${index + 1} transom ${division + 1}`,
            point(0, station, 0.1),
            point(1, station, 0.1),
            division === 0 ? 0.24 : 0.075,
            0.16,
            division === 0 ? frame : recess,
            division === 0 ? 'floor-band' : 'transom'
          )
        )
      }
    })
    if (edge % 5 !== 0) {
      out.push(
        beam(
          `${name} - folded corner pier ${edge}`,
          point(0, y, 0.19),
          point(0, y + height, 0.19),
          0.28,
          0.28,
          frame,
          'corner-pier'
        )
      )
    }
  })
}
