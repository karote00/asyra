import { integerCoordinates } from './dyadic.js'

export interface PlanarPatch {
  faces: number[]
  edges: [number, number][]
  basis: readonly [number, number, number]
}

/** Geometry-only connectivity; this does not certify identical shading or projected coverage. */
export function preparePlanarPatches(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>
) {
  if (positions.length % 3 || indices.length % 3) {
    throw new Error('Invalid planar source layout')
  }

  const integers = integerCoordinates(positions)
  const vertexCount = positions.length / 3,
    faceCount = indices.length / 3
  const identities = new Map<string, number>(),
    canonical: number[] = []

  for (let i = 0; i < vertexCount; i++) {
    const key = [
      positions[i * 3],
      positions[i * 3 + 1],
      positions[i * 3 + 2]
    ].join(',')

    if (!identities.has(key)) {
      identities.set(key, i)
    }

    canonical.push(identities.get(key) as number)
  }

  const parent = Array.from({ length: faceCount }, (_, i) => i)

  const find = (face: number) => {
    let root = face

    while (parent[root] !== root) {
      root = parent[root]
    }

    while (parent[face] !== face) {
      const next = parent[face]

      parent[face] = root
      face = next
    }

    return root
  }

  const planes: string[] = [],
    areas: bigint[] = [],
    degenerate: number[] = []
  const edgeMap = new Map<
    string,
    {
      face: number
      edge: number
      a: number
      b: number
      ca: number
      cb: number
    }[]
  >()
  const boundaryMasks = new Uint8Array(faceCount).fill(7)

  const gcd = (a: bigint, b: bigint) => {
    a = a < 0n ? -a : a
    b = b < 0n ? -b : b
    while (b) {
      const r = a % b

      a = b
      b = r
    }

    return a
  }

  let planeEvaluations = 0,
    edgeVisits = 0

  for (let face = 0; face < faceCount; face++) {
    const ids = [
      indices[face * 3],
      indices[face * 3 + 1],
      indices[face * 3 + 2]
    ]

    if (
      ids.some((id) => !Number.isInteger(id) || id < 0 || id >= vertexCount)
    ) {
      throw new Error('Invalid planar source index')
    }

    const [a, b, c] = ids.map((id) => integers.slice(id * 3, id * 3 + 3))
    const u = b.map((v, i) => v - a[i]),
      v = c.map((value, i) => value - a[i])
    const normal = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0]
    ]

    planeEvaluations++
    areas[face] = normal.reduce((sum, n) => sum + n * n, 0n)
    if (areas[face] === 0n) {
      degenerate.push(face)
      boundaryMasks[face] = 0
      planes[face] = ''
      continue
    }

    const plane = [...normal, -normal.reduce((sum, n, i) => sum + n * a[i], 0n)]
    const divisor = plane.reduce(gcd, 0n)

    planes[face] = plane.map((value) => value / divisor).join(',')
    for (let i = 0; i < 3; i++) {
      const a = ids[i],
        b = ids[(i + 1) % 3],
        ca = canonical[a],
        cb = canonical[b]
      const key = `${Math.min(ca, cb)},${Math.max(ca, cb)}`
      const edge = edgeMap.get(key) ?? []

      edge.push({ face, edge: i, a, b, ca, cb })
      edgeMap.set(key, edge)
      edgeVisits++
    }
  }

  for (const edges of edgeMap.values()) {
    if (edges.length !== 2) {
      continue
    }

    const [a, b] = edges

    if (a.ca !== b.cb || a.cb !== b.ca || planes[a.face] !== planes[b.face]) {
      continue
    }

    const left = find(a.face),
      right = find(b.face)

    parent[Math.max(left, right)] = Math.min(left, right)
  }

  const patches: PlanarPatch[] = [],
    roots = new Map<number, number>()
  const facePatch = new Int32Array(faceCount).fill(-1)
  const best: bigint[] = []

  for (let face = 0; face < faceCount; face++) {
    if (!planes[face]) {
      continue
    }

    const root = find(face)
    let id = roots.get(root)
    const basis = [
      indices[face * 3],
      indices[face * 3 + 1],
      indices[face * 3 + 2]
    ] as const

    if (id === undefined) {
      id = patches.length
      roots.set(root, id)
      patches.push({ faces: [], edges: [], basis })
      best.push(areas[face])
    }

    if (areas[face] > best[id]) {
      patches[id].basis = basis
      best[id] = areas[face]
    }

    patches[id].faces.push(face)
    facePatch[face] = id
  }

  for (const edges of edgeMap.values()) {
    if (
      edges.length === 2 &&
      edges[0].ca === edges[1].cb &&
      edges[0].cb === edges[1].ca &&
      facePatch[edges[0].face] === facePatch[edges[1].face]
    ) {
      for (const edge of edges) {
        boundaryMasks[edge.face] &= ~(1 << edge.edge)
      }

      continue
    }

    for (const edge of edges) {
      patches[facePatch[edge.face]].edges.push([edge.a, edge.b])
    }
  }

  return {
    patches,
    facePatch,
    boundaryMasks,
    degenerate,
    planeEvaluations,
    edgeVisits
  }
}
