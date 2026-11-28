import { expect, it } from 'vitest'
import { glyphTriangles } from '../lettering'

it('retains sloped antialiased glyph boundaries instead of quantizing them to rectangular pixel runs', () => {
  const size = 16,
    data = new Uint8ClampedArray(size * size * 4)

  for (let y = 2; y < 14; y++) {
    for (let x = 2; x < 14; x++) {
      data[(y * size + x) * 4 + 3] = Math.max(
        0,
        Math.min(255, Math.round((y - x * 0.65 - 1.2) * 255 + 128))
      )
    }
  }

  const mesh = glyphTriangles(data, size, 1, 1)
  const edges = new Map<string, { count: number; a: number[]; b: number[] }>()

  for (let i = 0; i < mesh.indices.length; i += 3) {
    const p = mesh.indices
      .slice(i, i + 3)
      .map((id) => mesh.positions.slice(id * 3, id * 3 + 2))

    for (let j = 0; j < 3; j++) {
      const a = p[j],
        b = p[(j + 1) % 3]
      const key = [a.join(','), b.join(',')].sort().join(':')
      const old = edges.get(key)

      edges.set(key, { a, b, count: (old?.count ?? 0) + 1 })
    }
  }

  expect(
    [...edges.values()].some(
      ({ count, a, b }) =>
        count === 1 &&
        Math.abs(a[0] - b[0]) > 1e-5 &&
        Math.abs(a[1] - b[1]) > 1e-5
    )
  ).toBe(true)
})
