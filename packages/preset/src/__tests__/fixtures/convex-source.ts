import { integerCoordinates } from './dyadic.js'

/** Test-only topology certificate on the same Float32 vertices uploaded for discovery. */
export function certifyConvexSource(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>
) {
  const vertices: number[][] = []
  const ids: number[] = []
  const unique = new Map<string, number>()
  const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  let planeTests = 0,
    exactPredicates = 0

  const result = (direction: number) => ({
    direction,
    bounds,
    vertices: vertices.length,
    planeTests,
    exactPredicates
  })

  if (positions.length % 3 || indices.length % 3 || indices.length < 12) {
    return result(0)
  }

  for (let i = 0; i < positions.length; i += 3) {
    const p = [
      Math.fround(positions[i]),
      Math.fround(positions[i + 1]),
      Math.fround(positions[i + 2])
    ]

    if (!p.every(Number.isFinite)) {
      return result(0)
    }

    const key = p.join(',')
    let id = unique.get(key)

    if (id === undefined) {
      id = vertices.length
      vertices.push(p)
      unique.set(key, id)
      p.forEach((v, axis) => {
        bounds[axis] = Math.min(bounds[axis], v)
        bounds[axis + 3] = Math.max(bounds[axis + 3], v)
      })
    }

    ids.push(id)
  }

  const faces: number[][] = []
  const edges = new Map<number, { count: number; winding: number }>()

  for (let i = 0; i < indices.length; i += 3) {
    const face = [indices[i], indices[i + 1], indices[i + 2]]

    if (
      face.some((id) => !Number.isInteger(id) || id < 0 || id >= ids.length)
    ) {
      return result(0)
    }

    const mapped = face.map((id) => ids[id])

    if (new Set(mapped).size !== 3) {
      return result(0)
    }

    faces.push(mapped)
    for (let e = 0; e < 3; e++) {
      const a = mapped[e],
        b = mapped[(e + 1) % 3]
      const key = Math.min(a, b) * vertices.length + Math.max(a, b)
      const entry = edges.get(key) ?? { count: 0, winding: 0 }

      entry.count++
      entry.winding += a < b ? 1 : -1
      edges.set(key, entry)
    }
  }

  if (
    [...edges.values()].some((edge) => edge.count !== 2 || edge.winding !== 0)
  ) {
    return result(0)
  }

  let integers: bigint[][] | undefined

  const integerVertices = () => {
    if (integers) {
      return integers
    }

    const values = integerCoordinates(vertices.flat())

    integers = vertices.map((_, i) => values.slice(i * 3, i * 3 + 3))

    return integers
  }

  const orientation = (a: number, b: number, c: number, p: number) => {
    planeTests++
    const ab = vertices[b].map((v, i) => v - vertices[a][i])
    const ac = vertices[c].map((v, i) => v - vertices[a][i])
    const ap = vertices[p].map((v, i) => v - vertices[a][i])
    const terms = [
      ab[0] * ac[1] * ap[2],
      ab[1] * ac[2] * ap[0],
      ab[2] * ac[0] * ap[1],
      -ab[2] * ac[1] * ap[0],
      -ab[1] * ac[0] * ap[2],
      -ab[0] * ac[2] * ap[1]
    ]
    const determinant = terms.reduce((sum, term) => sum + term, 0)
    const permanent = terms.reduce((sum, term) => sum + Math.abs(term), 0)

    if (permanent === 0 || Math.abs(determinant) > permanent * 3e-15) {
      return Math.sign(determinant)
    }

    exactPredicates++
    const exact = integerVertices()
    const x = exact[b].map((v, i) => v - exact[a][i])
    const y = exact[c].map((v, i) => v - exact[a][i])
    const z = exact[p].map((v, i) => v - exact[a][i])
    const value =
      x[0] * (y[1] * z[2] - y[2] * z[1]) +
      x[1] * (y[2] * z[0] - y[0] * z[2]) +
      x[2] * (y[0] * z[1] - y[1] * z[0])

    return Number(value > 0n) - Number(value < 0n)
  }

  let direction = 0

  for (const [a, b, c] of faces) {
    let volume = false

    for (let p = 0; p < vertices.length; p++) {
      if (p === a || p === b || p === c) {
        continue
      }

      const sign = orientation(a, b, c, p)

      if (!sign) {
        continue
      }

      volume = true
      if (direction && direction !== -sign) {
        return result(0)
      }

      direction = -sign
    }

    if (!volume) {
      return result(0)
    }
  }

  return result(direction)
}
