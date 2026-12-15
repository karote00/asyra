import { it, expect, vi } from 'vitest'
import {
  samples,
  frameAt,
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
    expect(
      project(camera(i), data.a, frameAt(data.a, i).displacement * 2, false, 3)
    ).toHaveLength(4)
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

it('reads the bounding samples once for a whole frame and preserves static step values', () => {
  const sample = samples('static', '+X', false)
  const values = sample.values
  const reads: number[] = []

  sample.values = new Proxy(values, {
    get(target, key) {
      if (typeof key === 'string' && /^\d+$/.test(key)) {
        reads.push(Number(key))
      }

      return Reflect.get(target, key, target)
    }
  })
  const frame = frameAt(sample, 12.25)

  expect(frame.reading).toBe(values[12])
  expect(frame.displacement).toBeCloseTo(
    values[12] * 0.75 + values[13] * 0.25,
    6
  )
  const full = project(camera(0), sample, frame.displacement * 20, false, 6)
  const cut = project(camera(0), sample, frame.displacement * 20, false, 2)

  expect(full[2]).toEqual(cut[2])
  expect(full[6].corners[0]).toBe(
    (80 + frame.displacement * 0.3).toFixed(2) + ' 32.55'
  )
  expect(reads).toEqual([12, 13])
  expect(frameAt(sample, 20).displacement).toBe(values[20])
  expect(reads).toEqual([12, 13, 20])
  const opposite = samples('static', '-X', false)

  expect(frameAt(opposite, 12.25).displacement).toBe(-frame.displacement)
  const shape = samples('shape', '+Y', false)

  expect(frameAt(shape, 0.5).displacement).toBeCloseTo(shape.values[1] / 2, 6)
})
