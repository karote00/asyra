import { expect, it } from 'vitest'
import {
  prepareMeshes,
  projectMeshes,
  type TriangleMesh
} from './fixtures/general-mesh.js'

function mesh(positions: number[], indices: number[]): TriangleMesh {
  return {
    kind: 'mesh',
    shape: { kind: 'triangles', positions, indices },
    position: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    color: 0,
    opacity: 1,
    wireframe: false,
    selectable: true
  }
}

function fan(count = 32) {
  const positions = [0, 0, 0]

  for (let i = 0; i < count; i++) {
    positions.push(
      Math.cos((i * 2 * Math.PI) / count),
      Math.sin((i * 2 * Math.PI) / count),
      0
    )
  }

  const indices = Array.from({ length: count }, (_, i) => [
    0,
    i + 1,
    ((i + 1) % count) + 1
  ]).flat()

  return mesh(positions, indices)
}

it('prepares planar fan topology once and retains it across camera projections', () => {
  const source = fan(),
    before = JSON.stringify(source),
    prepared = prepareMeshes([source])
  const topology = prepared.meshes[0].topology

  expect(topology?.patches).toHaveLength(1)
  expect(topology.patches[0].faces).toHaveLength(32)
  expect(topology.patches[0].edges).toHaveLength(32)
  expect([...topology.boundaryMasks]).toEqual(Array(32).fill(2))
  for (const x of [0, 0.1, -0.2]) {
    projectMeshes(
      prepared,
      {
        kind: 'camera',
        position: [x, 0, 3],
        target: [0, 0, 0],
        fov: 45,
        near: 0.1,
        far: 10
      },
      16,
      16
    )
  }

  expect(prepared.meshes[0].topology).toBe(topology)
  expect(JSON.stringify(source)).toBe(before)
})
it('preserves annular holes instead of replacing a rim with its convex hull', () => {
  const positions = [
    -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5,
    0.5, 0, -0.5, 0.5, 0
  ]
  const indices = Array.from({ length: 4 }, (_, i) => {
    const j = (i + 1) % 4

    return [i, j, j + 4, i, j + 4, i + 4]
  }).flat()
  const topology = prepareMeshes([mesh(positions, indices)]).meshes[0].topology

  expect(topology?.patches).toHaveLength(1)
  expect(topology.patches[0].edges).toHaveLength(8)
  let twiceArea = 0

  for (const [a, b] of topology.patches[0].edges) {
    twiceArea +=
      positions[a * 3] * positions[b * 3 + 1] -
      positions[a * 3 + 1] * positions[b * 3]
  }

  expect(twiceArea / 2).toBe(3)
  expect([...topology.boundaryMasks]).toEqual([1, 2, 1, 2, 1, 2, 1, 2])
})
it('retains disconnected planes, nonmanifold seams and positive tiny creases', () => {
  for (const crease of [2 ** -30, 2 ** -70]) {
    const topology = prepareMeshes([
      mesh([0, 0, 0, 1, 0, 0, 1, 1, crease, 0, 1, 0], [0, 1, 2, 0, 2, 3])
    ]).meshes[0].topology

    expect(topology?.patches).toHaveLength(2)
  }

  expect(
    prepareMeshes([
      mesh(
        [0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2, 1, 0],
        [0, 1, 2, 3, 4, 5]
      )
    ]).meshes[0].topology?.patches
  ).toHaveLength(2)
  expect(
    prepareMeshes([
      mesh(
        [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, -1, 0, 1, 1, 0],
        [0, 1, 2, 1, 0, 3, 0, 1, 4]
      )
    ]).meshes[0].topology?.patches
  ).toHaveLength(3)
})
it('joins repeated exact source vertices but preserves reversed and degenerate faces', () => {
  const positions = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]

  expect(
    prepareMeshes([mesh(positions, [0, 1, 2, 3, 4, 5])]).meshes[0].topology
      ?.patches
  ).toHaveLength(1)
  expect(
    prepareMeshes([mesh(positions, [0, 1, 2, 5, 4, 3])]).meshes[0].topology
      ?.patches
  ).toHaveLength(2)
  const topology = prepareMeshes([mesh(positions, [0, 1, 2, 0, 1, 1])])
    .meshes[0].topology

  expect(topology?.degenerate).toEqual([1])
  expect(topology.patches.flatMap((patch) => patch.faces)).toEqual([0])
})

it('retains boundaries of coincident opposite-facing planar surfaces', () => {
  const source = mesh([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2, 2, 1, 0])
  const before = JSON.stringify(source)
  const topology = prepareMeshes([source]).meshes[0].topology

  expect(topology.patches).toHaveLength(2)
  expect(topology.patches.map((patch) => patch.faces)).toEqual([[0], [1]])
  expect(topology.patches.map((patch) => patch.edges.length)).toEqual([3, 3])
  expect([...topology.boundaryMasks]).toEqual([7, 7])
  expect(topology.degenerate).toEqual([])
  expect(JSON.stringify(source)).toBe(before)
})

it('reuses shared geometry topology across poses and invalidates replacement arrays', () => {
  const source = fan()

  if (source.shape.kind !== 'triangles') {
    throw new Error('Missing source triangles')
  }

  const changed = {
    ...source,
    shape: { ...source.shape, positions: [...source.shape.positions] }
  }
  const prepared = prepareMeshes([
    source,
    { ...source, position: [2, 0, 0] },
    changed
  ])

  expect(prepared.topologyPreparations).toBe(2)
  expect(prepared.topologyFacesPrepared).toBe(64)
  expect(prepared.meshes[0].topology).toBe(prepared.meshes[1].topology)
  expect(prepared.meshes[0].topology).not.toBe(prepared.meshes[2].topology)
  for (const x of [0, 0.1]) {
    projectMeshes(
      prepared,
      {
        kind: 'camera',
        position: [x, 0, 3],
        target: [0, 0, 0],
        fov: 45,
        near: 0.1,
        far: 10
      },
      16,
      16
    )
  }

  expect(prepared.topologyPreparations).toBe(2)
  expect(prepared.topologyFacesPrepared).toBe(64)
})
