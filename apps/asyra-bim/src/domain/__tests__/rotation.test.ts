import { expect, it } from 'vitest'
import { rotationDegrees, rotationFromDegrees } from '../rotation.js'

it.each([
  [0, 0, 0],
  [90, 0, 0],
  [30, 40, -70],
  [20, 90, 50],
  [20, -90, 50],
  [170, 89.999, -160]
])(
  'round trips orientation [%s, %s, %s] through intrinsic XYZ degree fields',
  (...angles) => {
    const q = rotationFromDegrees(angles)
    const restored = rotationFromDegrees(rotationDegrees(q))
    const dot = q.reduce((sum, value, i) => sum + value * restored[i], 0)

    expect(Math.abs(dot)).toBeCloseTo(1, 10)
    expect(Math.hypot(...restored)).toBeCloseTo(1, 12)
  }
)

it('rejects malformed and nonfinite angles', () => {
  expect(() => rotationFromDegrees([1, 2])).toThrow()
  expect(() => rotationFromDegrees([0, Infinity, 0])).toThrow()
})
