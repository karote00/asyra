import type { ProjectedFace } from './general-coverage-reference.js'
import { preparePlanarPatches } from './planar-patches.js'

/** Certified source interiors with independent foreground depth/color boundaries. */
export function preparedBoundaryCases() {
  const color: [number, number, number] = [0.4, 0.6, 0.8]

  const faces = (positions: number[], indices: number[]) => {
    const topology = preparePlanarPatches(positions, indices)

    return Array.from(
      { length: indices.length / 3 },
      (_, face): ProjectedFace => ({
        id: face,
        polygon: [0, 1, 2].map((corner) => {
          const vertex = indices[face * 3 + corner] * 3

          return [positions[vertex], positions[vertex + 1]] as const
        }),
        depth: [0, 0, 0],
        boundaryMask: topology.boundaryMasks[face],
        color
      })
    )
  }

  const square = faces([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3])
  const result = (
    [
      ['separated foreground', [0, 0, -1]],
      ['crossing foreground', [1, -0.5, -0.125]],
      ['coincident depth boundary', [1, -1, 0]]
    ] as const
  ).map(([name, depth]) => ({
    name,
    pixel: [0, 0],
    faces: [
      ...square,
      {
        id: 2,
        polygon: [
          [0, 0.25],
          [1, 0.25],
          [0.5, 0.9]
        ],
        depth,
        color: [0, 0, 0]
      } as ProjectedFace
    ]
  }))
  const positions = [
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.25, 0.25, 0, 0.75, 0.25, 0, 0.75,
    0.75, 0, 0.25, 0.75, 0
  ]
  const indices = Array.from({ length: 4 }, (_, i) => {
    const j = (i + 1) % 4

    return [i, j, j + 4, i, j + 4, i + 4]
  }).flat()

  return [
    ...result,
    {
      name: 'coincident foreground edge',
      pixel: [0, 0],
      faces: [
        ...square,
        {
          id: 2,
          polygon: [
            [0, 0],
            [1, 1],
            [0, 1]
          ],
          depth: [0, 0, -1],
          color: [0, 0, 0]
        } as ProjectedFace
      ]
    },
    {
      name: 'prepared annular hole',
      pixel: [0, 0],
      faces: faces(positions, indices)
    }
  ]
}

/** Input coordinates remain representable after the native Float32 handoff. */
export function footprintCases() {
  const rectangle = (x: number, y: number, w: number, h: number) => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h]
  ]

  const fixtures = [
    {
      name: 'duplicate',
      polygons: [rectangle(0, 0, 1, 1), rectangle(0, 0, 1, 1)],
      area: 1
    },
    {
      name: 'adjacent',
      polygons: [rectangle(0, 0, 0.5, 1), rectangle(0.5, 0, 0.5, 1)],
      area: 1
    },
    { name: 'touching', polygons: [rectangle(-1, 0, 1, 1)], area: 0 },
    {
      name: 'hole',
      polygons: [
        rectangle(0, 0, 1, 0.25),
        rectangle(0, 0.75, 1, 0.25),
        rectangle(0, 0.25, 0.25, 0.5),
        rectangle(0.75, 0.25, 0.25, 0.5)
      ],
      area: 0.75
    },
    {
      name: 'clipped overlap',
      polygons: [
        rectangle(-0.25, -0.25, 0.75, 0.75),
        rectangle(0.25, 0.25, 0.5, 0.5)
      ],
      area: 0.4375
    }
  ]

  for (const width of [2 ** -10, 2 ** -20, 2 ** -23]) {
    for (const phase of [0, 0.125, 0.5, 1 - width]) {
      fixtures.push({
        name: `thin ${width} - phase ${phase}`,
        polygons: [rectangle(phase, 0, width, 1)],
        area: width
      })
    }
  }

  fixtures.push({
    name: 'tiny at origin',
    polygons: [rectangle(0, 0, 2 ** -30, 1)],
    area: 2 ** -30
  })

  return fixtures.map(({ name, polygons, area }) => ({
    name,
    pixel: [0, 0] as [number, number],
    area,
    faces: polygons.flatMap((polygon, index): ProjectedFace[] => [
      {
        id: index * 2,
        polygon: [polygon[0], polygon[1], polygon[2]] as [number, number][],
        depth: [0, 0, 0],
        color: [0, 0, 0]
      },
      {
        id: index * 2 + 1,
        polygon: [polygon[0], polygon[2], polygon[3]] as [number, number][],
        depth: [0, 0, 0],
        color: [0, 0, 0]
      }
    ])
  }))
}

export function uniformSurfaceCase() {
  const square = footprintCases()[0].faces.slice(0, 2)

  return {
    name: 'uniform output across changing nearest surfaces',
    pixel: [0, 0] as [number, number],
    faces: Array.from({ length: 72 }, (_, i) =>
      square.map((face) => ({
        ...face,
        id: i * 2 + face.id,
        depth: [(-2 * i) / 71, 0, (i / 71) ** 2] as [number, number, number]
      }))
    ).flat()
  }
}

export function hiddenSurfaceCases() {
  const square = footprintCases()[0].faces.slice(0, 2)

  return [2, 72].map((count) => ({
    name: `hidden depth layers - ${count}`,
    pixel: [0, 0] as [number, number],
    faces: [
      ...square.map((face) => ({
        ...face,
        depth: [0, 0, -1] as [number, number, number]
      })),
      ...Array.from({ length: count }, (_, i) =>
        square.map((face) => ({
          ...face,
          id: 2 + i * 2 + face.id,
          depth: [0, 0, i] as [number, number, number],
          color: [1, 1, 1] as [number, number, number]
        }))
      ).flat()
    ]
  }))
}

export function continuityCases() {
  const faces: ProjectedFace[] = []

  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const a = [0.25 + x / 8, 0.25 + y / 8] as const
      const b = [a[0] + 0.125, a[1]] as const
      const c = [b[0], b[1] + 0.125] as const
      const d = [a[0], c[1]] as const

      for (const polygon of [
        [a, b, c],
        [a, c, d]
      ]) {
        faces.push({
          id: faces.length,
          polygon,
          depth: [1, 2, -4],
          color: [0, 0, 0]
        })
      }
    }
  }

  const base: ProjectedFace[] = [
    {
      id: 0,
      polygon: [
        [0, 0],
        [1, 0],
        [1, 1]
      ],
      depth: [0, 0, 0],
      color: [0, 0, 0]
    },
    {
      id: 2,
      polygon: [
        [0, 0],
        [1, 1],
        [0, 1]
      ],
      depth: [0, 0, 0],
      color: [0, 0, 0]
    }
  ]
  const contrast: ProjectedFace = {
    id: 1,
    polygon: [
      [-1, -1],
      [3, -1],
      [-1, 3]
    ],
    depth: [1, -1, 0],
    color: [1, 0, 0]
  }
  const cases: { name: string; faces: ProjectedFace[] }[] = [
    { name: 'continuous tessellation', faces },
    { name: 'edge-coincident depth intersection', faces: [...base, contrast] },
    {
      name: 'coplanar identity tie',
      faces: [...base, { ...contrast, depth: [0, 0, 0] }]
    },
    {
      name: 'different shade seam',
      faces: [base[0], { ...base[1], color: [0, 1, 0] }, contrast]
    },
    {
      name: 'different depth seam',
      faces: [base[0], { ...base[1], depth: [0, 0, -0.25] }, contrast]
    },
    {
      name: 'nonmanifold shared edge',
      faces: [...base, { ...base[0], id: 3, depth: [0, 0, 0.25] }, contrast]
    }
  ]

  return cases.map((sample) => ({
    ...sample,
    pixel: [0, 0] as [number, number]
  }))
}

export function hiddenIntersectionCase() {
  const faces: ProjectedFace[] = [
    {
      id: 0,
      polygon: [
        [-2, -2],
        [6, -2],
        [-2, 6]
      ],
      depth: [0, 0, -10],
      color: [0, 0, 0]
    }
  ]

  for (let i = 0; i < 16; i++) {
    const x = i / 64

    faces.push({
      id: i + 1,
      polygon: [
        [x, 0.125],
        [x + 0.75, 0.25],
        [x + 0.25, 0.875]
      ],
      depth: [i / 8, (i % 3) / 4, -i / 16],
      color: [i / 16, (i % 3) / 4, 1]
    })
  }

  return {
    name: 'hidden intersecting surfaces',
    pixel: [0, 0] as [number, number],
    faces
  }
}

export function uncoveredSliverCases() {
  return [2 ** -10, 2 ** -20, 2 ** -30].map((width) => ({
    name: `uncovered sliver - ${width}`,
    pixel: [0, 0] as [number, number],
    faces: [
      {
        id: 0,
        polygon: [
          [width, -1],
          [3, -1],
          [width, 3]
        ],
        depth: [0, 0, -1],
        color: [0, 0, 0]
      },
      {
        id: 1,
        polygon: [
          [-1, -1],
          [4, -1],
          [-1, 4]
        ],
        depth: [0, 0, 0],
        color: [1, 0, 0]
      }
    ] as ProjectedFace[]
  }))
}
