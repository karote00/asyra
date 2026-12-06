import { admitMember, type Member } from '../domain/member.js'
import { sculptedPylon, pylonAnchor } from './pylon.js'
import { assembleMembers, block, member, between, beam } from './members.js'

const concrete = 0xd8d8cf,
  steel = 0xb5c2c2,
  road = 0x566068,
  white = 0xe8e5d9

/** Split stations follow Highway Engineering Fig. Abstract-2 (chainages 6049-6550). */
export function bridgeSection(x: number): {
  gap: number
  width: number
  elevation: number
} {
  const extent = x < 0 ? 331 : 170
  const t = Math.min(1, Math.abs(x) / extent)
  const spread = (1 + Math.cos(Math.PI * t)) / 2

  // Parabolic vertical alignment with tangent straight approaches.
  const station = Math.max(-450, Math.min(175, x))
  const local = station + 137.5
  const elevation =
    30 - (local / 312.5) ** 2 - ((2 * local) / 312.5 ** 2) * (x - station)

  return {
    gap: 18 * spread,
    width: 22.35 + 4.15 * spread,
    elevation
  }
}

/** Reconstructed section contours; the published tower elevation is -11.4 to +200 m. */
export function danjiangBridge(): readonly Member[] {
  const out: Member[] = []

  sculptedPylon(out)

  out.push(
    member(
      'P130 - elliptical pile cap 77 by 44 m',
      'foundation',
      {
        kind: 'loft',
        height: 5,
        centerX: [0, 0, 0, 0],
        centerZ: [0, 0, 0, 0],
        radiusX: [38.5, 38.5, 38.5, 38.5],
        radiusZ: [22, 22, 22, 22],
        tolerance: 0.01
      },
      [0, -16.4, 0],
      0xa8afac
    )
  )

  // Each strip is a tapered section between analytic stations, not a stack of boxes.
  const strip = (
    name: string,
    a: number,
    b: number,
    side: number,
    offset: (x: number) => number,
    width: (x: number) => number,
    thickness: number,
    above: number,
    color: number,
    role: string
  ) => {
    const start = [
      a,
      bridgeSection(a).elevation + above - thickness / 2,
      side * offset(a)
    ] as const
    const end = [
      b,
      bridgeSection(b).elevation + above - thickness / 2,
      side * offset(b)
    ] as const

    out.push(
      admitMember({
        ...member(
          name,
          role,
          {
            kind: 'skew-prism',
            height: b - a,
            width: thickness,
            topWidth: thickness,
            depth: width(a),
            topDepth: width(b),
            offsetX: -(end[1] - start[1]),
            offsetZ: end[2] - start[2],
            sectionInset: role === 'deck' ? 4 : 0
          },
          start,
          color
        ),
        rotation: [0, 0, -Math.SQRT1_2, Math.SQRT1_2]
      })
    )
  }

  const inner = (x: number) => bridgeSection(x).gap / 2

  const outer = (x: number) => inner(x) + bridgeSection(x).width

  const centre = (x: number) => inner(x) + bridgeSection(x).width / 2

  // Four metre stations bound the analytic curve-to-chord deviation below 1 cm.
  for (let x = -600; x < 320; x += 4) {
    const end = Math.min(x + 4, 320)

    for (const side of [-1, 1]) {
      const label = `Deck ${side} - station ${x}`

      strip(
        label,
        x,
        end,
        side,
        centre,
        (x) => bridgeSection(x).width,
        4.1,
        0,
        steel,
        'deck'
      )
      strip(
        `${label} - traffic surface`,
        x,
        end,
        side,
        (x) => inner(x) + 7.8,
        () => 14.4,
        0.09,
        0.09,
        road,
        'road'
      )
      strip(
        `${label} - pedestrian and cycle path`,
        x,
        end,
        side,
        (x) => outer(x) - 2.55,
        () => 5,
        0.18,
        0.18,
        0xa6b1ac,
        'footway'
      )
      for (const [key, offset] of [
        ['median', (x: number) => inner(x) + 0.35],
        ['cycle', (x: number) => outer(x) - 5.2],
        ['edge', (x: number) => outer(x) - 0.15]
      ] as const) {
        strip(
          `${label} - ${key} curb`,
          x,
          end,
          side,
          offset,
          () => 0.28,
          0.4,
          0.4,
          concrete,
          'curb'
        )
      }

      for (const height of [0.65, 1.2]) {
        const a = [
          x,
          bridgeSection(x).elevation + height,
          side * (outer(x) - 0.15)
        ] as const
        const b = [
          end,
          bridgeSection(end).elevation + height,
          side * (outer(end) - 0.15)
        ] as const

        out.push(
          between(
            `${label} - guard rail ${height}`,
            a,
            b,
            0.045,
            white,
            'railing'
          )
        )
      }

      out.push(
        beam(
          `${label} - railing post`,
          [x, bridgeSection(x).elevation, side * (outer(x) - 0.15)],
          [x, bridgeSection(x).elevation + 1.25, side * (outer(x) - 0.15)],
          0.07,
          0.07,
          white,
          'railing-post'
        )
      )
      for (let spacing = 1; spacing < 4; spacing++) {
        const station = x + spacing,
          z = side * (outer(station) - 0.15),
          base = bridgeSection(station).elevation

        out.push(
          beam(
            `${label} - baluster ${spacing}`,
            [station, base + 0.18, z],
            [station, base + 1.2, z],
            0.035,
            0.035,
            white,
            'railing-baluster'
          )
        )
      }

      if ((x + 600) % 12 === 0) {
        for (const lane of [4.1, 7.6, 11.1]) {
          strip(
            `${label} - lane marking ${lane}`,
            x,
            end,
            side,
            (x) => inner(x) + lane,
            () => 0.15,
            0.008,
            0.104,
            white,
            'road-marking'
          )
        }
      }
    }
  }

  const stations = [-600, -525, -450, 175, 250, 320]

  stations.forEach((x, index) => {
    const cap = bridgeSection(x).elevation - 4.1
    const width = bridgeSection(x).gap / 2 + bridgeSection(x).width / 2

    out.push(
      block(
        `P${index < 3 ? 100 + index * 10 : 140 + (index - 3) * 10} - pier stem`,
        4.5,
        13,
        5.5,
        [x, -3, 0],
        concrete,
        'pier-stem',
        3.7,
        4.5
      )
    )
    for (const side of [-1, 1]) {
      out.push(
        member(
          `Pier ${x} - Y arm ${side}`,
          'pier-arm',
          {
            kind: 'loft',
            height: cap - 10,
            centerX: [0, 0, 0, 0],
            centerZ: [0, side * width * 0.2, side * width * 0.85, side * width],
            radiusX: [1.85, 1.85, 2.2, 2.2],
            radiusZ: [2.25, 2.25, 2.5, 2.5],
            tolerance: 0.02
          },
          [x, 10, 0],
          concrete
        )
      )
      out.push(
        block(
          `Pier ${x} - bearing ${side}`,
          3.2,
          0.45,
          3.2,
          [x, cap - 0.45, side * width],
          0x555b5b,
          'bearing'
        )
      )
    }
  })
  for (const direction of [-1, 1]) {
    const count = direction === -1 ? 27 : 20
    const last = direction === -1 ? 435 : 166
    const title = direction === -1 ? 'Bali' : 'Tamsui'

    for (let i = 1; i <= count; i++) {
      const x = direction * (32 + ((last - 32) * (i - 1)) / (count - 1))
      const y = 82 + (108 * (i - 1)) / (count - 1)

      for (const side of [-1, 1]) {
        const deckAnchor = [
          x,
          bridgeSection(x).elevation + 0.7,
          side * (outer(x) - 6.1)
        ] as const
        const towerAnchor = pylonAnchor(y, direction, side)

        out.push(
          between(
            `${title} - stay ${i} side ${side}`,
            deckAnchor,
            towerAnchor,
            0.14,
            white,
            'stay'
          )
        )
        for (const longitudinal of [-0.48, 0.48]) {
          for (const transverse of [-0.34, 0.34]) {
            out.push(
              member(
                `${title} - anchor bolt ${i} ${side} ${longitudinal} ${transverse}`,
                'anchor-bolt',
                {
                  kind: 'round',
                  radius: 0.045,
                  topRadius: 0.045,
                  height: 0.12,
                  tolerance: 0.0001
                },
                [
                  x + longitudinal,
                  bridgeSection(x).elevation + 0.7,
                  deckAnchor[2] + transverse
                ],
                steel
              )
            )
          }
        }

        out.push(
          between(
            `${title} - tower socket ${i} ${side}`,
            towerAnchor,
            towerAnchor.map(
              (v, axis) =>
                v +
                (deckAnchor[axis] - v) /
                  Math.hypot(...deckAnchor.map((n, j) => n - towerAnchor[j]))
            ) as [number, number, number],
            0.22,
            steel,
            'tower-socket'
          )
        )
        const length = Math.hypot(
          ...towerAnchor.map((v, axis) => v - deckAnchor[axis])
        )
        const collarEnd = deckAnchor.map(
          (v, axis) => v + ((towerAnchor[axis] - v) * 2.4) / length
        ) as [number, number, number]

        out.push(
          between(
            `${title} - anchor sleeve ${i} side ${side}`,
            deckAnchor,
            collarEnd,
            0.28,
            steel,
            'stay-anchor'
          )
        )
        out.push(
          block(
            `${title} - anchor plinth ${i} side ${side}`,
            1.6,
            0.65,
            1.1,
            [x, bridgeSection(x).elevation + 0.05, deckAnchor[2]],
            concrete,
            'anchor-plinth'
          )
        )
      }
    }
  }

  for (let x = -588; x < 320; x += 24) {
    for (const side of [-1, 1]) {
      const z = side * (outer(x) - 5.3),
        y = bridgeSection(x).elevation

      out.push(
        between(
          `Lighting pole ${x} ${side}`,
          [x, y, z],
          [x + 1.4, y + 7.5, z],
          0.1,
          steel,
          'lighting-pole'
        )
      )
      out.push(
        beam(
          `Luminaire ${x} ${side}`,
          [x + 1.4, y + 7.5, z],
          [x + 2.6, y + 7.5, z],
          0.12,
          0.4,
          white,
          'luminaire'
        )
      )
    }
  }

  return assembleMembers(out)
}
