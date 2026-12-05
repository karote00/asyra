import { solidFill } from '../domain/fill.js'
import { admitMember, type Geometry, type Member } from '../domain/member.js'
import type { Point } from '../geometry/solids.js'

export const LandmarkSources = Object.freeze({
  taipei: {
    title: 'Taipei 101',
    url: 'https://land.dof.gov.taipei/cp.aspx?n=F2C9F6EA2A053B01',
    known: '508 m overall height; 101 above-ground floors.',
    estimated:
      'Exterior reconstruction: tier stations, facade grid, podium, crown and structural sections are estimated. No interior or as-built geometry is asserted.'
  },
  bridge: {
    title: 'Danjiang Bridge',
    url: 'https://www.zha.com/projects/architecture/danjiang-bridge?disclaimer=true',
    known:
      '450 m main span; architect describes a 200 m mast. Main bridge length 920 m follows the Highway Bureau.',
    estimated:
      '200 m mast is measured from the demo deck datum, not the government 211.4 m datum. Profile, width, pier positions, stay count and anchors are reconstruction assumptions.'
  }
})
const identity = [0, 0, 0, 1] as const

export function member(
  name: string,
  role: string,
  geometry: Geometry,
  position: Point = [0, 0, 0],
  color = 0x7f9caa
): Member {
  return admitMember({
    name,
    role,
    geometry,
    position,
    rotation: identity,
    fill: solidFill(color)
  })
}

export function block(
  name: string,
  width: number,
  height: number,
  depth: number,
  position: Point,
  color: number,
  role = 'envelope',
  topWidth = width,
  topDepth = depth
): Member {
  return member(
    name,
    role,
    { kind: 'prism', width, depth, height, topWidth, topDepth },
    position,
    color
  )
}

/** Y-axis member aligned to two admitted endpoints, without engine-specific math. */
export function between(
  name: string,
  a: Point,
  b: Point,
  radius: number,
  color: number,
  role = 'stay'
): Member {
  const d = b.map((n, i) => n - a[i]),
    length = Math.hypot(...d)

  if (length < 0.001) {
    throw new Error('Endpoints must be distinct')
  }

  const unit = d.map((n) => n / length)
  const q = [unit[2], 0, -unit[0], 1 + unit[1]]
  const norm = Math.hypot(...q)
  const rotation = norm < 1e-12 ? [1, 0, 0, 0] : q.map((n) => n / norm)

  return admitMember({
    ...member(
      name,
      role,
      {
        kind: 'round',
        radius,
        topRadius: radius,
        height: length,
        tolerance: Math.min(0.001, radius / 40)
      },
      a,
      color
    ),
    rotation
  })
}

export function taipei101(): readonly Member[] {
  const glass = 0x477e89,
    trim = 0x9bb6b3,
    dark = 0x38585f
  const out: Member[] = [
    block('Podium - estimated', 110, 24, 85, [0, 0, 0], 0x9daaa5),
    block('Lower tower - estimated', 48, 31, 48, [0, 24, 0], glass)
  ]

  for (let tier = 0; tier < 8; tier++) {
    const y = 55 + tier * 42,
      w = 39 - tier * 0.55,
      top = w + 9

    out.push(
      block(
        `Tier ${tier + 1} - estimated`,
        w,
        40,
        w,
        [0, y, 0],
        glass,
        'envelope',
        top,
        top
      )
    )
    out.push(
      block(
        `Tier ${tier + 1} cornice - estimated`,
        top + 1.2,
        2,
        top + 1.2,
        [0, y + 40, 0],
        trim,
        'cornice'
      )
    )
    for (let band = 1; band < 8; band++) {
      const station = band * 5,
        edge = (w + (9 * station) / 40) / 2

      for (const side of [-1, 1]) {
        out.push(
          block(
            `Tier ${tier + 1} band ${band} X ${side}`,
            edge * 2,
            0.42,
            0.22,
            [0, y + station, side * edge],
            trim,
            'facade-band'
          )
        )
        out.push(
          block(
            `Tier ${tier + 1} band ${band} Z ${side}`,
            0.22,
            0.42,
            edge * 2,
            [side * edge, y + station, 0],
            trim,
            'facade-band'
          )
        )
      }
    }

    for (let grid = -4; grid <= 4; grid++) {
      for (const side of [-1, 1]) {
        const ratio = grid / 10

        out.push(
          between(
            `Tier ${tier + 1} mullion X ${grid} ${side}`,
            [ratio * w, y, (side * w) / 2],
            [ratio * top, y + 40, (side * top) / 2],
            0.15,
            dark,
            'mullion'
          )
        )
        out.push(
          between(
            `Tier ${tier + 1} mullion Z ${grid} ${side}`,
            [(side * w) / 2, y, ratio * w],
            [(side * top) / 2, y + 40, ratio * top],
            0.15,
            dark,
            'mullion'
          )
        )
      }
    }
  }

  out.push(
    block(
      'Crown lower - estimated',
      29,
      29,
      29,
      [0, 391, 0],
      glass,
      'crown',
      25,
      25
    )
  )
  out.push(
    block(
      'Crown upper - estimated',
      22,
      28,
      22,
      [0, 420, 0],
      glass,
      'crown',
      14,
      14
    )
  )
  out.push(
    member(
      'Spire - 508 m summit',
      'spire',
      {
        kind: 'round',
        radius: 3.8,
        topRadius: 0.15,
        height: 60,
        tolerance: 0.001
      },
      [0, 448, 0],
      0xc0b991
    )
  )

  return Object.freeze(out)
}

export function danjiangBridge(): readonly Member[] {
  const deckY = 30,
    towerX = -10
  const out: Member[] = [
    block(
      'Main deck - 920 m',
      920,
      3.2,
      44.7,
      [0, deckY - 3.2, 0],
      0x9fa8aa,
      'deck'
    ),
    block(
      'Carriageway - estimated',
      920,
      0.12,
      30,
      [0, deckY, 0],
      0x4d5b61,
      'road'
    ),
    member(
      'Sculpted mast - 200 m reconstruction',
      'tower',
      {
        kind: 'loft',
        height: 200,
        centerX: [0, -12, 12, 3],
        centerZ: [0, 0, 0, 0],
        radiusX: [8, 12, 4, 0.8],
        radiusZ: [5, 4, 2.5, 0.65],
        tolerance: 0.02
      },
      [towerX, deckY, 0],
      0xeee9dd
    )
  ]

  for (const side of [-1, 1]) {
    out.push(
      block(
        `Edge parapet ${side} - estimated`,
        920,
        1.2,
        0.35,
        [0, deckY, side * 22.1],
        0xdadbd2,
        'parapet'
      )
    )
    out.push(
      block(
        `Lane stripe ${side} - estimated`,
        920,
        0.015,
        0.18,
        [0, deckY + 0.12, side * 5],
        0xefe9d5,
        'road-marking'
      )
    )
  }

  for (const x of [-460, -330, -200, towerX, 440, 460]) {
    out.push(
      member(
        `Pier ${x} - estimated`,
        'pier',
        {
          kind: 'round',
          radius: 3.2,
          topRadius: 4,
          height: 26.8,
          tolerance: 0.003
        },
        [x, 0, 0],
        0xb7bcba
      )
    )
  }

  for (const direction of [-1, 1]) {
    const count = direction === 1 ? 24 : 23

    for (let i = 1; i <= count; i++) {
      const x = towerX + direction * (30 + (420 * i) / count)
      const y = deckY + 90 + (100 * i) / count
      // Anchor x follows the same analytic centerline used by the mast.
      const t = (y - deckY) / 200,
        u = 1 - t
      const center =
        towerX + 3 * u * u * t * -12 + 3 * u * t * t * 12 + t * t * t * 3

      for (const side of [-1, 1]) {
        out.push(
          between(
            `Stay ${direction} ${i} ${side} - estimated`,
            [x, deckY + 0.6, side * 20],
            [center, y, side * 1.4],
            0.16,
            0xd5d7d1
          )
        )
      }
    }
  }

  return Object.freeze(out)
}
