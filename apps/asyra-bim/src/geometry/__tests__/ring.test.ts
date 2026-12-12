import { expect, it } from 'vitest'
import { annularMember } from '../ring.js'
import { assertSolid, volume } from './solid-oracle.js'

it('keeps an open ring centre with smooth normals, closed rims and bounded volume error', () => {
  const shape = annularMember(4.15, 3.85, 0.25, 0.001)

  assertSolid(shape)
  expect(
    Math.abs(volume(shape) / (Math.PI * (4.15 ** 2 - 3.85 ** 2) * 0.25) - 1)
  ).toBeLessThan(0.001)
  for (let i = 0; i < shape.positions.length; i += 3) {
    const r = Math.hypot(shape.positions[i], shape.positions[i + 2])

    expect(r).toBeGreaterThanOrEqual(3.85 - 1e-10)
  }

  expect(() => annularMember(1, 1, 1, 0.001)).toThrow()
})
