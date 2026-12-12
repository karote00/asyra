import { test, expect, vi } from 'vitest'
import { prepareHeights } from '../heights'
import { height, shift } from '../../domain/district'
test('one height computation per vertex feeds the three physical states even across repeated seeks', () => {
  const positions = {
    count: 200,

    getX: (i: number) => i - 100,

    getZ: (i: number) => i / 2
  }
  const base = vi.fn(height),
    delta = vi.fn(shift)
  const rows = prepareHeights(positions, base, delta)

  for (const n of [0, 1, 2, 1, 2, 0]) {
    const row = rows(n)

    expect(rows(n)).toBe(row)
    for (const i of [0, 99, 199]) {
      const x = positions.getX(i),
        z = positions.getZ(i)

      expect(row[i]).toBeCloseTo(height(x, z) + shift(x, z, n), 4)
    }
  }

  expect(base).toHaveBeenCalledTimes(200)
  expect(delta).toHaveBeenCalledTimes(400)
})
