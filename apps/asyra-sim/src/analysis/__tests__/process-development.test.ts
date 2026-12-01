import { expect, it } from 'vitest'
import { developerArrival } from '../lithography/development'
it('L04 matches constant and layered developer travel times under refinement', () => {
  for (const layers of [4, 8, 16]) {
    const n = 9,
      dz = 0.8 / layers
    const speed = Array.from({ length: n * (layers + 1) }, (_, i) =>
      Math.floor(i / n) <= layers / 2 ? 0.2 : 0.4
    )

    expect(developerArrival(speed, n, layers, 0.25, dz).at(-1)).toBeCloseTo(
      0.4 / 0.2 + 0.4 / 0.4,
      10
    )
    expect(
      developerArrival(speed.fill(0.4), n, layers, 0.25, dz).at(-1)
    ).toBeCloseTo(2, 10)
  }
})
it('L04 preserves inaccessible resist and stops at the substrate', () => {
  const speed = new Float64Array(25).fill(1)

  speed.fill(0, 10, 15)
  const t = developerArrival(speed, 5, 4, 0.25, 0.25)

  expect(t).toHaveLength(25)
  expect(t[8]).toBe(0.25)
  expect(t.slice(10).every((v) => v === Infinity)).toBe(true)
})
