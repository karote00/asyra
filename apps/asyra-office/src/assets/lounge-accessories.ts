import {
  append,
  box,
  cylinder,
  ellipsoid,
  emptyMesh,
  lathe,
  tube,
  type Vec
} from './geometry'
import { part, placeParts, type AssetPart } from './catalog'

/** Curved bronze floor lamp, built at a ground-contact origin in metres. */
export function loungeFloorLamp(): AssetPart[] {
  const path: Vec[] = [
    [0, 0, 0.024],
    [0, 0, 1.06]
  ]

  for (let i = 1; i <= 32; i++) {
    const a = (Math.PI * i) / 32

    path.push([0, 0.085 * (Math.cos(a) - 1), 1.06 + 0.085 * Math.sin(a)])
  }

  path.push([0, -0.17, 1.05])
  const profile = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24,
      u = 1 - t

    return [
      u ** 3 * 0.017 +
        3 * u * u * t * 0.018 +
        3 * u * t * t * 0.06 +
        t ** 3 * 0.1,
      u ** 3 * 1.05 +
        3 * u * u * t * 1.01 +
        3 * u * t * t * 0.965 +
        t ** 3 * 0.954
    ]
  })
  const shade = lathe(
    [...profile].reverse().concat(
      profile.map(([r, z]) => [r - 0.002, z]),
      [[0.1, 0.954]]
    ),
    64,
    true
  )

  return [
    part(
      'base',
      lathe(
        [
          [0, 0],
          [0.085, 0],
          [0.09, 0.005],
          [0.09, 0.014],
          [0.085, 0.024],
          [0, 0.024]
        ],
        64,
        true
      ),
      0x66513c,
      'metal',
      0.28
    ),
    part('curved-stem', tube(path, 0.007, 12), 0x66513c, 'metal', 0.28),
    ...placeParts(
      [part('shade', shade, 0xa9824b, 'metal', 0.31)],
      [0, -0.17, 0]
    ),
    ...placeParts(
      [
        {
          ...part(
            'diffuser',
            ellipsoid([0.065, 0.065, 0.045], 32, 20),
            0xfff0c5,
            'plain',
            0.35
          ),
          emissive: 0xffe5ac,
          emissiveIntensity: 1.5
        }
      ],
      [0, -0.17, 0.932]
    )
  ].map((p) => (p.material === 'metal' ? { ...p, metalness: 0.72 } : p))
}

export function loungeRug(): AssetPart[] {
  const pile = cylinder(1.012, 0.012, 1.012, 128)

  for (let i = 0; i < pile.positions.length; i += 3) {
    pile.uvs[(i / 3) * 2] = 0.5 + pile.positions[i] / 2.024
    pile.uvs[(i / 3) * 2 + 1] = 0.5 + pile.positions[i + 1] / 2.024
  }

  return [
    ...placeParts([part('pile', pile, 0x89848b, 'woven-rug')], [0, 0, 0.006]),
    part(
      'binding',
      lathe(
        [
          [1.012, 0],
          [1.022, 0],
          [1.025, 0.003],
          [1.025, 0.009],
          [1.022, 0.012],
          [1.012, 0.012],
          [1.012, 0]
        ],
        128,
        true
      ),
      0x706b75,
      'fabric'
    )
  ]
}

export function loungeTableBook(): AssetPart[] {
  const parts: AssetPart[] = []

  for (const z of [0.001, 0.025]) {
    parts.push(
      ...placeParts(
        [part('cover-' + z, box([0.225, 0.16, 0.002], 0.001), 0x9ca5b1)],
        [0, 0, z]
      )
    )
  }

  parts.push(
    ...placeParts(
      [part('pages', box([0.217, 0.152, 0.022], 0.001), 0xeee8dc)],
      [0.002, 0, 0.013]
    )
  )
  parts.push(
    ...placeParts(
      [part('binding', box([0.004, 0.16, 0.026], 0.001), 0x7d899b)],
      [-0.1105, 0, 0.013]
    )
  )
  const edges = emptyMesh()

  for (let i = 1; i < 8; i++) {
    append(edges, box([0.216, 0.00025, 0.00025]), [
      0.002,
      -0.0761,
      0.002 + (i * 0.022) / 8
    ])
  }

  parts.push(part('page-edges', edges, 0xc5c0b7))

  return parts
}

/** Frame front is -Y. The cloth folds over a peg whose rear end enters the wall. */
export function hangingPhoto(width: number, height: number): AssetPart[] {
  const rail = 0.009,
    parts: AssetPart[] = []

  for (const sign of [-1, 1]) {
    parts.push(
      ...placeParts(
        [
          part(
            'vertical-' + sign,
            box([rail, 0.016, height], 0.001),
            0xede5d6,
            'wood'
          )
        ],
        [(sign * (width - rail)) / 2, 0, 0]
      )
    )
    parts.push(
      ...placeParts(
        [
          part(
            'horizontal-' + sign,
            box([width - rail * 2, 0.016, rail], 0.001),
            0xede5d6,
            'wood'
          )
        ],
        [0, 0, (sign * (height - rail)) / 2]
      )
    )
  }

  parts.push(
    ...placeParts(
      [
        part('mat', box([width - rail * 2, 0.003, height - rail * 2]), 0xf7f2e7)
      ],
      [0, -0.004, 0]
    )
  )
  const strap = emptyMesh(),
    top = height / 2 + 0.045
  const points: Vec[] = [
    [0, -0.001, height / 2 - 0.012],
    [0, -0.003, top - 0.003],
    [0, 0.001, top + 0.003],
    [0, 0.006, top - 0.003],
    [0, 0.006, height / 2 - 0.012]
  ]

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      dy = b[1] - a[1],
      dz = b[2] - a[2]

    append(
      strap,
      box([0.014, 0.0012, Math.hypot(dy, dz)]),
      [0, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [(-Math.atan2(dy, dz) * 180) / Math.PI, 0, 0]
    )
  }

  parts.push(part('cloth-loop', strap, 0x9a8061, 'fabric'))
  const peg = emptyMesh()

  append(peg, cylinder(0.0027, 0.018, 0.0027, 16), [0, 0.004, top], [90, 0, 0])
  append(peg, cylinder(0.004, 0.002, 0.004, 16), [0, -0.006, top], [90, 0, 0])
  parts.push(part('wall-peg', peg, 0x6b5740, 'metal', 0.4))

  return parts
}

/** Pale flowers emerge from the existing small shrub's soil, not from open air. */
export function smallFlowers(): AssetPart[] {
  const stems = emptyMesh(),
    petals = emptyMesh(),
    centres = emptyMesh()

  for (const [x, y, z] of [
    [-0.028, 0.005, 0.23],
    [0.025, 0.018, 0.25],
    [0, -0.03, 0.205],
    [0.012, 0.035, 0.21]
  ]) {
    append(
      stems,
      tube(
        [
          [0, 0, 0.075],
          [x * 0.6, y * 0.6, z - 0.05],
          [x, y, z]
        ],
        0.0015,
        6
      )
    )
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5

      append(
        petals,
        ellipsoid([0.009, 0.005, 0.003], 10, 6),
        [x + Math.cos(a) * 0.007, y + Math.sin(a) * 0.007, z],
        [15, 0, (a * 180) / Math.PI]
      )
    }

    append(centres, ellipsoid([0.003, 0.003, 0.002], 8, 6), [x, y, z + 0.002])
  }

  return [
    part('flower-stems', stems, 0x536937, 'leaf'),
    part('petals', petals, 0xf2e8cf),
    part('flower-centres', centres, 0xd4b755)
  ]
}
