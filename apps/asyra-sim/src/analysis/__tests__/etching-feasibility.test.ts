import { expect, it } from 'vitest'
import { normalSpeed, SectionFront } from '../etching/front'
import { etchingDefaults, etchingFront, measureSlice } from '../etching/model'

it('derives plane, circle and cubic limits in the section frame', () => {
  const slow = 1,
    fast = 3

  expect(normalSpeed(0, 1, slow, fast)).toBe(fast)
  expect(
    normalSpeed(Math.sqrt(2 / 3), 1 / Math.sqrt(3), slow, fast)
  ).toBeCloseTo(slow, 12)
  expect(normalSpeed(1, 0, slow, fast)).toBe(slow + (fast - slow) / 4)
  const front = new SectionFront(
    128,
    (x) => x * 0.22 + 2,
    () => -0.4
  )
  const contour = front.contour(1.5, 12, 4)

  for (let i = 0; i < contour.length; i += 2) {
    expect(
      Math.abs(Math.hypot(contour[i] - 0.22, contour[i + 1]) - 1.4)
    ).toBeLessThan(0.0002)
  }
})
it('resolves the isotropic opening and bounds refinement error on the reference grids', () => {
  let priorError = Infinity

  for (const resolution of [32, 64, 128]) {
    const input = { ...etchingDefaults, resolution, slow: 0.3e-6 }
    const r = input.fast * input.duration
    const s = measureSlice(etchingFront(input), input, input.duration)
    const errors = s.contour.flatMap((x, i) =>
      i % 2
        ? []
        : [
            Math.abs(
              Math.hypot(
                Math.max(0, Math.abs(x) - input.opening / 2),
                s.contour[i + 1]
              ) - r
            )
          ]
    )
    const error = Math.max(...errors)

    expect(error).toBeLessThan(priorError)
    expect(error).toBeLessThan((2 * input.width) / resolution)
    for (const m of [s.depth, s.leftUndercut, s.rightUndercut]) {
      expect(Math.abs(m - r)).toBeLessThan(r * 0.01)
    }

    priorError = error
  }
})
