import { describe, expect, it } from 'vitest'
import {
  polygonArea,
  resolvePixel,
  type ProjectedFace
} from './fixtures/general-coverage-reference.js'

const face = (
  id: number,
  x0: number,
  x1: number,
  z: number,
  color: readonly [number, number, number]
): ProjectedFace => ({
  id,
  polygon: [
    [x0, 0],
    [x1, 0],
    [x1, 1],
    [x0, 1]
  ],
  depth: [0, 0, z],
  color
})

describe('general visible-region reference', () => {
  it('retains exact pixel boundaries when clipping large covering triangles', () => {
    const scene: ProjectedFace[] = [100, 101].map((distance, id) => ({
      id,
      polygon: [
        [-19313 / distance, -19313 / distance],
        [57939 / distance, -19313 / distance],
        [-19313 / distance, 57939 / distance]
      ],
      depth: [0, 0, -1 / distance],
      color: [0, 0, 0]
    }))

    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const result = resolvePixel(scene, x, y, [1, 1, 1])

        expect(result.visibleFaces).toEqual([{ id: 0, area: 1 }])
      }
    }
  })
  it('retains tiny visible area under framebuffer translation without product cancellation', () => {
    const size = 1 / 65536

    for (const [x, y] of [
      [0, 0],
      [4096, 2048],
      [-4096, 2048]
    ]) {
      expect(
        polygonArea([
          [x, y],
          [x + size, y],
          [x + size, y + size],
          [x, y + size]
        ])
      ).toBe(size * size)
      expect(
        polygonArea([
          [x, y],
          [x + size, y + size],
          [x + 2 * size, y + 2 * size]
        ])
      ).toBe(0)
    }
  })
  it('subtracts the union of multiple overlapping occluders only once', () => {
    const scene = [
      face(0, 0, 1, 0.5, [0, 0, 0]),
      face(1, 0, 0.6, 0, [1, 1, 1]),
      face(2, 0.4, 0.8, -0.2, [1, 1, 1])
    ]

    expect(resolvePixel(scene, 0, 0, [1, 1, 1]).color[0]).toBeCloseTo(0.8, 12)
    expect(
      resolvePixel([...scene].reverse(), 0, 0, [1, 1, 1]).color[0]
    ).toBeCloseTo(0.8, 12)
  })

  it('preserves holes in nonconvex projected geometry and exact shared-edge coverage', () => {
    const scene = [
      face(0, 0, 0.25, 0, [0, 0, 0]),
      face(1, 0.75, 1, 0, [0, 0, 0])
    ]

    expect(resolvePixel(scene, 0, 0, [1, 1, 1]).color).toEqual([0.5, 0.5, 0.5])
    expect(
      resolvePixel(
        [face(0, 0, 0.5, 0, [1, 0, 0]), face(1, 0.5, 1, 0, [0, 1, 0])],
        0,
        0,
        [1, 1, 1]
      ).color
    ).toEqual([0.5, 0.5, 0])
  })

  it('resolves intersecting depth planes and removes fully hidden surfaces', () => {
    const a = face(0, 0, 1, 0, [0, 0, 0])

    a.depth = [1, 0, -0.5]
    expect(
      resolvePixel(
        [a, face(1, 0, 1, 0, [1, 1, 1]), face(2, 0, 1, 0.8, [1, 0, 0])],
        0,
        0,
        [1, 1, 1]
      ).color[0]
    ).toBeCloseTo(0.5, 12)
  })

  it('uses stable primitive identity for exact coplanar ties instead of input order', () => {
    const scene = [face(2, 0, 1, 0, [0, 1, 0]), face(1, 0, 1, 0, [1, 0, 0])]

    expect(resolvePixel(scene, 0, 0, [1, 1, 1]).color).toEqual([1, 0, 0])
    expect(resolvePixel([...scene].reverse(), 0, 0, [1, 1, 1]).color).toEqual([
      1, 0, 0
    ])
  })
})

// Homogeneous clipping must precede division, including an eye-plane crossing.
import { clipTriangle } from './fixtures/general-mesh.js'
it('clips crossing triangles before perspective division without infinite vertices', () => {
  const polygon = clipTriangle([
    [-0.2, -0.2, 0, 1],
    [0.2, -0.2, 0, 1],
    [0, 0.2, -2, -1]
  ])

  expect(polygon.length).toBeGreaterThan(2)
  expect(
    polygon.every(
      (p) => p.every(Number.isFinite) && p[3] > 0 && Math.abs(p[2]) <= p[3]
    )
  ).toBe(true)
})

import { subtractPolygon } from './fixtures/general-coverage-reference.js'
it('does not duplicate visible regions when clipping creates repeated boundary vertices', () => {
  expect(
    subtractPolygon(
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1]
      ],
      [
        [0, 0],
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1]
      ]
    )
  ).toEqual([])
})

it('matches independent interval visibility with many overlapping layers', () => {
  for (let phase = 0; phase < 12; phase++) {
    const intervals = Array.from({ length: 7 }, (_, i) => ({
      x0: ((i * 17 + phase * 3) % 71) / 100,
      x1: 0,
      z: (i % 3) / 10,
      value: i / 8
    }))

    intervals.forEach((interval) => {
      interval.x1 = Math.min(1, interval.x0 + 0.3)
    })
    const endpoints = [
      ...new Set([
        0,
        1,
        ...intervals.flatMap((interval) => [interval.x0, interval.x1])
      ])
    ].sort((a, b) => a - b)
    let expected = 0

    for (let i = 1; i < endpoints.length; i++) {
      const center = (endpoints[i] + endpoints[i - 1]) / 2
      const visible = intervals
        .filter((interval) => center > interval.x0 && center < interval.x1)
        .sort((a, b) => a.z - b.z)[0]

      expected += (endpoints[i] - endpoints[i - 1]) * (visible?.value ?? 1)
    }

    const actual = resolvePixel(
      intervals.map((interval, i) =>
        face(i, interval.x0, interval.x1, interval.z, [
          interval.value,
          interval.value,
          interval.value
        ])
      ),
      0,
      0,
      [1, 1, 1]
    )

    expect(actual.color[0]).toBeCloseTo(expected, 10)
  }
})

import {
  prepareMeshes,
  projectMeshes,
  type TriangleMesh,
  type ProbeCamera
} from './fixtures/general-mesh.js'
it('retains source preparation and proves tile occlusion against the unpruned full triangle set', () => {
  const mesh = (z: number, color: number, size: number): TriangleMesh => ({
    kind: 'mesh',
    shape: {
      kind: 'triangles',
      positions: [
        -size,
        -size,
        0,
        size,
        -size,
        0,
        size,
        size,
        0,
        -size,
        size,
        0
      ],
      indices: [0, 1, 2, 0, 2, 3]
    },
    position: [0, 0, z],
    rotation: [0, 0, 0, 1],
    color,
    opacity: 1,
    wireframe: false,
    selectable: true
  })

  const sources = [
    mesh(0, 0xff0000, 0.9),
    mesh(-0.2, 0, 0.3),
    mesh(0.3, 0x00ff00, 0.12)
  ]
  const prepared = prepareMeshes(sources)
  const before = prepared.meshes.map((item) => ({
    buffer: item.world,
    values: [...item.world]
  }))
  const camera: ProbeCamera = {
    kind: 'camera',
    position: [0, 0, 2],
    target: [0, 0, 0],
    fov: 45,
    near: 0.1,
    far: 10
  }
  const projected = projectMeshes(prepared, camera, 16, 16, 4)

  expect(projected.removedOccluded).toBeGreaterThan(0)
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const candidates = projected.tiles[
        Math.floor(y / 4) * 4 + Math.floor(x / 4)
      ].map((id) => projected.faces[id])
      const expected = resolvePixel(projected.faces, x, y, [1, 1, 1])
      const actual = resolvePixel(candidates, x, y, [1, 1, 1])

      actual.color.forEach((value, channel) =>
        expect(value).toBeCloseTo(expected.color[channel], 9)
      )
    }
  }

  const changed = { ...camera, position: [0.1, 0.2, 2] as const }

  expect(projectMeshes(prepared, changed, 16, 16).faces).toEqual(
    projectMeshes(prepareMeshes(sources), changed, 16, 16).faces
  )
  prepared.meshes.forEach((item, i) => {
    expect(item.world).toBe(before[i].buffer)
    expect([...item.world]).toEqual(before[i].values)
  })
})

it('does not duplicate visible area when a depth clip terminates on an existing vertex', () => {
  const faces: ProjectedFace[] = [
    {
      id: 0,
      polygon: [
        [-0.2, -0.1],
        [0.6, 0],
        [0.2, 0.7]
      ],
      depth: [0, 0, 0],
      color: [0, 0, 0]
    },
    {
      id: 1,
      polygon: [
        [-0.03, 0.01],
        [0.77, 0.11],
        [0.37, 0.81]
      ],
      depth: [0.5, 1 / 3, -0.1],
      color: [1 / 6, 0.5, 1 / 3]
    }
  ]
  // Independent dense point classification is only a coarse oracle for this
  // large reference error. Exact boundary tests keep their tighter tolerance.
  let expected = 0
  const steps = 512

  for (let y = 0; y < steps; y++) {
    for (let x = 0; x < steps; x++) {
      const px = (x + 0.5) / steps,
        py = (y + 0.5) / steps
      let nearest = Infinity,
        value = 1

      for (const face of faces) {
        const inside = face.polygon.every((a, i) => {
          const b = face.polygon[(i + 1) % face.polygon.length]

          return (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]) >= 0
        })
        const z = face.depth[0] * px + face.depth[1] * py + face.depth[2]

        if (inside && z < nearest) {
          nearest = z
          value = face.color[0]
        }
      }

      expected += value / (steps * steps)
    }
  }

  expect(resolvePixel(faces, 0, 0, [1, 1, 1]).color[0]).toBeCloseTo(expected, 3)
})
