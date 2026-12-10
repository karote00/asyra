import { describe, it, expect } from 'vitest'
import { rasterFootprint } from './fixtures/raster-footprint.js'
import { polygonArea } from './fixtures/general-coverage-reference.js'
import { clipPlane } from './fixtures/visible-coverage.js'
import type { PixelPoint } from './fixtures/coverage-oracle.js'

const inside = (polygon: PixelPoint[], p: PixelPoint) =>
  polygon.every((a, i) => {
    const b = polygon[(i + 1) % polygon.length]

    return (
      (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-9
    )
  })

describe('conservative raster work footprint', () => {
  it('contains every translated source corner without changing the triangle', () => {
    for (let angle = 0; angle < 32; angle++) {
      const a = (angle * Math.PI) / 16
      const triangle: PixelPoint[] = [
        [0, 0],
        [Math.cos(a) * 10, Math.sin(a) * 10],
        [Math.cos(a + 0.001) * 10, Math.sin(a + 0.001) * 10]
      ]
      const source = JSON.stringify(triangle)

      for (const order of [triangle, [...triangle].reverse()]) {
        const hull = rasterFootprint(order, 0.5)

        expect(hull.length).toBeLessThanOrEqual(7)
        for (const p of triangle) {
          for (const x of [-0.5, 0.5]) {
            for (const y of [-0.5, 0.5]) {
              expect(inside(hull, [p[0] + x, p[1] + y])).toBe(true)
            }
          }
        }
      }

      expect(JSON.stringify(triangle)).toBe(source)
    }
  })
  it('includes every pixel with positive source area through subpixel phases', () => {
    for (let phase = 0; phase < 16; phase++) {
      const x = phase / 17
      const triangle: PixelPoint[] = [
        [x, 0.2],
        [4 + x, 4.2],
        [4 + x, 4.201]
      ]
      const hull = rasterFootprint(triangle, 0.5)

      for (let y = -1; y <= 6; y++) {
        for (let x = -1; x <= 6; x++) {
          let polygon = [...triangle]

          for (const plane of [
            [1, 0, -x],
            [-1, 0, x + 1],
            [0, 1, -y],
            [0, -1, y + 1]
          ]) {
            polygon = clipPlane(polygon, plane)
          }

          if (polygonArea(polygon) > 0) {
            expect(inside(hull, [x + 0.5, y + 0.5])).toBe(true)
          }
        }
      }
    }
  })
  it('bounds diagonal sliver work by source length instead of rectangle area', () => {
    const triangle: PixelPoint[] = [
      [0, 0],
      [1000, 1000],
      [1000, 1000.001]
    ]
    const hull = rasterFootprint(triangle, 0.5)

    expect(polygonArea(hull)).toBeCloseTo(polygonArea(triangle) + 2001.001, 7)
    expect(polygonArea(hull)).toBeLessThan(2002)
  })
})
