import { it, expect, vi } from 'vitest'
import {
  samples,
  createLibrary,
  compatible,
  validateSample,
  floorValue,
  loadPair
} from '../samples'
import { camera, project } from '../projection'
it('shares prepared samples across scrubs, rotations and floor cuts', () => {
  const compute = vi.fn(samples)
  const read = createLibrary(compute)
  const first = read('static', '+X')

  expect(compute).toHaveBeenCalledTimes(2)
  expect(first.a.values[20]).toBeCloseTo(58)
  expect(first.b.values[20]).toBeCloseTo(36.54)
  expect(floorValue(first.a, 20, 2)).toBeCloseTo(29)
  for (let i = 0; i < 20; i++) {
    const data = read('static', '+X')

    expect(data).toBe(first)
    expect(project(camera(i), data.a, i, 2, false, 3)).toHaveLength(4)
  }

  expect(compute).toHaveBeenCalledTimes(2)
  expect(read('static', '-X').a.values[20]).toBe(-58)
  expect(compute).toHaveBeenCalledTimes(4)
  const history = read('history', '+X')

  expect(history.a.steps[100]).toBe(1)
  expect(history.a.values[0]).toBe(0)
  expect(history.a.values.some((v) => Math.abs(v) > 0)).toBe(true)
  const normalized = read('shape', '+Y').a

  expect(floorValue(normalized, 90, 6) / 40).toBeCloseTo(1)
  expect(floorValue(normalized, 270, 6) / 40).toBeCloseTo(-1)
})
it('blocks incompatible axes, revisions, units, missing or corrupt samples', () => {
  const { a, b } = loadPair('history', '+X')

  for (const patch of [
    { id: 'other' },
    { axis: '-Y' as const },
    { basis: 'other' },
    { levels: 4 },
    { unit: 'cm' },
    { steps: b.steps.slice(1) }
  ]) {
    expect(compatible(a, { ...b, ...patch })).toBe(false)
  }

  b.values[5] = Number.NaN
  expect(validateSample(b)).toBe(false)
  expect(() => loadPair('history', '+X', () => b)).toThrow()
})

it('interpolates only display samples between timed readings and leaves static steps discrete', () => {
  const { a } = loadPair('history', '+X')
  const expected = (a.values[110] + a.values[111]) / 2

  expect(floorValue(a, 110.5, 6)).toBeCloseTo(expected, 6)
  expect(floorValue(a, 110, 6)).toBe(a.values[110])
  expect(floorValue(a, 1000, 6)).toBe(a.values[1000])
  const step = loadPair('static', '+X').a

  expect(floorValue(step, 10.9, 6)).toBe(step.values[10])
})
