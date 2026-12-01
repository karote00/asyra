import { it, expect } from 'vitest'
import { normalSpeed, SectionFront } from '../etching/front'
import {
  etchingDefaults,
  etchingFront,
  measureSlice,
  validEtchingInput
} from '../etching/model'
import { validEtchingSlice } from '../etching/result'
const input = { ...etchingDefaults, slow: etchingDefaults.fast }

const sample = (t: number) => measureSlice(etchingFront(input), input, t)

it('E01 preserves stationary fronts and advances planes by normal speed times duration', () => {
  const zero = { ...input, slow: 0, fast: 0 }

  expect(measureSlice(etchingFront(zero), zero, 2).contour).toEqual(
    sample(0).contour
  )
  // A translated semicircle carries supporting planes at every sampled angle.
  const f = new SectionFront(
    64,
    (x) => 1 + 0.2 * x,
    () => 0.25
  )
  const profile = f.contour(2, 8, 4)

  for (const theta of [Math.PI / 4, Math.PI / 2]) {
    const c = Math.cos(theta),
      s = Math.sin(theta)
    let support = -Infinity

    for (let j = 0; j < profile.length; j += 2) {
      support = Math.max(support, c * profile[j] + s * profile[j + 1])
    }

    expect(support).toBeCloseTo(1.5 + 0.2 * c, 12)
  }
})
it('E02 shrinks translated circles to the analytic radius across grid orientations', () => {
  for (const center of [-0.234, 0.37]) {
    const f = new SectionFront(
      128,
      (x) => 2 + x * center,
      () => -0.6
    )

    for (const t of [0.3, 1, 2]) {
      const p = f.contour(t, 8, 3)

      for (let i = 0; i < p.length; i += 2) {
        expect(
          Math.abs(Math.hypot(p[i] - center, p[i + 1]) - (2 - 0.6 * t))
        ).toBeLessThan(0.0002)
      }
    }
  }
})
it('E03 preserves cubic symmetry and local rates under scene placement', () => {
  // On this section [a,b,b] and [b,a,b] have identical fourth-power sums.
  for (const theta of [0, 0.41, Math.acos(1 / Math.sqrt(3)), Math.PI / 2]) {
    const a = Math.cos(theta),
      b = Math.sin(theta) / Math.sqrt(2)
    const expected = 0.1 + (0.2 * (3 * (b ** 4 + a ** 4 + b ** 4) - 1)) / 2

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        expect(normalSpeed(sx * Math.sin(theta), sz * a, 0.1, 0.3)).toBeCloseTo(
          expected,
          14
        )
      }
    }
  }

  expect(validEtchingInput({ ...input, sceneRotation: 0.2 })).toBe(false)
})
it('E04 matches central depth and both undercuts to isotropic travel beneath the intact mask', () => {
  for (const t of [2, 6, 12]) {
    const s = sample(t),
      r = input.fast * t
    const crossing = s.contour.findIndex((x, i) => i % 2 === 0 && x >= 0)

    expect(crossing).toBeGreaterThan(0)
    const x0 = s.contour[crossing - 2],
      x1 = s.contour[crossing]
    const center =
      s.contour[crossing - 1] +
      ((s.contour[crossing + 1] - s.contour[crossing - 1]) * -x0) / (x1 - x0)

    for (const m of [center, s.depth, s.leftUndercut, s.rightUndercut]) {
      expect(Math.abs(m - r)).toBeLessThan(r * 0.01)
    }

    for (let j = 0; j < s.contour.length; j += 2) {
      expect(s.contour[j + 1]).toBeGreaterThanOrEqual(0)
    }
  }
})
it('E04 rejects inaccessible cavities and reports finite-domain contact', () => {
  expect(validEtchingInput({ ...input, cavities: [[0, 1e-6]] })).toBe(false)
  for (const patch of [{ width: 9e-6 }, { thickness: 1e-6 }]) {
    const small = { ...input, ...patch }

    expect(() => measureSlice(etchingFront(small), small, 12)).toThrow(
      'boundary'
    )
  }
})
it('E05 refines angular sampling and preserves the front at shared output times', () => {
  let previous = Infinity

  for (const resolution of [32, 64, 128]) {
    const refined = { ...input, resolution },
      r = input.fast * input.duration
    const { contour } = measureSlice(
      etchingFront(refined),
      refined,
      input.duration
    )
    let error = 0

    for (let i = 0; i < contour.length; i += 2) {
      const edgeDistance = Math.max(0, Math.abs(contour[i]) - input.opening / 2)

      error = Math.max(
        error,
        Math.abs(Math.hypot(edgeDistance, contour[i + 1]) - r)
      )
    }

    expect(error).toBeLessThan(previous)
    previous = error
  }

  for (const speeds of [
    { slow: 0.01e-6, fast: 0.4e-6 },
    { slow: 0, fast: 0 },
    { slow: 0, fast: 0.4e-6 }
  ]) {
    const a = { ...input, ...speeds },
      f = etchingFront(a)
    let depth = 0

    for (let i = 0; i < a.slices; i++) {
      const time = (i * a.duration) / (a.slices - 1)
      const s = measureSlice(f, a, time)

      expect(validEtchingSlice(s, a, i)).toBe(true)
      expect(s.depth).toBeGreaterThanOrEqual(depth - 1e-18)
      depth = s.depth
      const b = { ...a, slices: 2 * a.slices - 1 }

      expect(
        measureSlice(etchingFront(b), b, (2 * i * b.duration) / (b.slices - 1))
      ).toEqual(s)
    }
  }
})
