import type { Member } from '../domain/member.js'
import { member, between, beam, block, facePoint } from './members.js'

/** Exterior reconstruction from ABRI Fig. 9.1 and finished pinnacle photographs. */
export function pinnacle(out: Member[]): void {
  const frame = 0x93aaa7,
    recess = 0x355c62

  // Square louvered service housing below the circular maintenance gallery.
  out.push(
    block(
      'Spire - equipment housing',
      9.2,
      10.7,
      9.2,
      [0, 448, 0],
      recess,
      'spire-base',
      7.8,
      7.8
    )
  )
  for (let row = 0; row < 22; row++) {
    const y = 448 + row * 0.48,
      width = 9.2 - ((y - 448) / 10.7) * 1.4

    for (let face = 0; face < 4; face++) {
      out.push(
        beam(
          `Spire - louver ${row} face ${face}`,
          facePoint(face, -width / 2, y, width / 2 + 0.12),
          facePoint(face, width / 2, y, width / 2 + 0.12),
          0.12,
          0.24,
          frame,
          'spire-louver'
        )
      )
    }
  }

  // The broad dish is a stepped annular platform, not a solid cone.
  for (let ring = 0; ring < 8; ring++) {
    const radius = 4.5 + 1.55 * Math.sin(((ring / 7) * Math.PI) / 2)

    out.push(
      member(
        `Spire - gallery ring ${ring}`,
        'spire-gallery',
        {
          kind: 'ring',
          radius,
          innerRadius: radius - 0.2,
          height: 0.16,
          tolerance: 0.003
        },
        [0, 458.2 + ring * 0.34, 0],
        frame
      )
    )
  }

  for (let rib = 0; rib < 32; rib++) {
    const angle = (rib * Math.PI) / 16

    out.push(
      between(
        `Spire - gallery rib ${rib}`,
        [4.5 * Math.cos(angle), 458.2, 4.5 * Math.sin(angle)],
        [6.05 * Math.cos(angle), 460.58, 6.05 * Math.sin(angle)],
        0.055,
        frame,
        'spire-gallery'
      )
    )
  }

  const stations = [
    [460.7, 489.8, 2.05, 1.25],
    [489.8, 505.8, 1.25, 0.9],
    [505.8, 508, 0.9, 0.15]
  ]

  stations.forEach(([base, end, radius, topRadius], index) => {
    out.push(
      member(
        `Spire - section ${index + 2}`,
        index === 2 ? 'spire' : 'spire-shaft',
        {
          kind: 'round',
          height: end - base,
          radius,
          topRadius,
          tolerance: 0.001
        },
        [0, base, 0],
        frame
      )
    )
    for (let fin = 0; fin < (index === 2 ? 0 : 16); fin++) {
      const angle = (fin * Math.PI) / 8

      out.push(
        between(
          `Spire - fin ${index} ${fin}`,
          [
            (radius + 0.06) * Math.cos(angle),
            base,
            (radius + 0.06) * Math.sin(angle)
          ],
          [
            (topRadius + 0.06) * Math.cos(angle),
            end,
            (topRadius + 0.06) * Math.sin(angle)
          ],
          0.045,
          recess,
          'spire-fin'
        )
      )
    }

    for (let level = base + 1.6; level < end - 0.1; level += 1.6) {
      const r = radius + ((topRadius - radius) * (level - base)) / (end - base)

      out.push(
        member(
          `Spire - collar at ${level}`,
          'spire-collar',
          {
            kind: 'ring',
            radius: r + (index === 1 ? 0.38 : 0.055),
            innerRadius: r,
            height: index === 1 ? 0.24 : 0.06,
            tolerance: 0.001
          },
          [0, level, 0],
          frame
        )
      )
    }
  })
}
