import { expect } from 'vitest'
import type { SolidMesh } from '../solids.js'

export function volume(mesh: SolidMesh): number {
  let result = 0

  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = mesh.indices
      .slice(i, i + 3)
      .map((index) => mesh.positions.slice(index * 3, index * 3 + 3))

    result +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6
  }

  return result
}

export function assertSolid(mesh: SolidMesh): void {
  const edges = new Map<string, { count: number; direction: number }>()

  const vertex = (index: number) =>
    mesh.positions
      .slice(index * 3, index * 3 + 3)
      .map((v) => v.toFixed(9))
      .join(',')

  expect(mesh.positions.every(Number.isFinite)).toBe(true)
  expect(mesh.normals.length).toBe(mesh.positions.length)
  for (let i = 0; i < mesh.normals.length; i += 3) {
    expect(Math.hypot(...mesh.normals.slice(i, i + 3))).toBeCloseTo(1, 10)
  }

  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ids = mesh.indices.slice(i, i + 3)
    const [a, b, c] = ids.map((index) =>
      mesh.positions.slice(index * 3, index * 3 + 3)
    )
    const u = b.map((v, j) => v - a[j])
    const v = c.map((n, j) => n - a[j])

    expect(
      Math.hypot(
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0]
      )
    ).toBeGreaterThan(0)
    for (let j = 0; j < 3; j++) {
      expect(ids[j]).toBeGreaterThanOrEqual(0)
      expect(ids[j]).toBeLessThan(mesh.positions.length / 3)
      const start = vertex(ids[j])
      const end = vertex(ids[(j + 1) % 3])
      const key = [start, end].sort().join('|')
      const previous = edges.get(key) ?? { count: 0, direction: 0 }

      edges.set(key, {
        count: previous.count + 1,
        direction: previous.direction + (start < end ? 1 : -1)
      })
    }
  }

  for (const edge of edges.values()) {
    expect(edge.count).toBe(2)
    expect(edge.direction).toBe(0)
  }

  expect(volume(mesh)).toBeGreaterThan(0)
}
