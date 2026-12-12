import { expect, it } from 'vitest'
import { opticalDefaults, optics } from '../lithography/model'
import { grid, sampleMask, validMask, type Aperture } from '../pattern/mask'
import {
  imageField,
  incident,
  spreadKernel,
  developerTime,
  conversion,
  breakthrough,
  validIllumination
} from '../pattern/image'

const circle: Aperture = { kind: 'circle', x: 1, y: 0, radius: 0.75 }
const line: Aperture = {
  kind: 'rectangle',
  x: -1,
  y: 0,
  width: 0.75,
  height: 3
}
const notch: Aperture = {
  kind: 'polygon',
  vertices: [
    { x: -2, y: -1 },
    { x: 0, y: -1 },
    { x: 0, y: 0 },
    { x: -1, y: 0 },
    { x: -1, y: 1 },
    { x: -2, y: 1 }
  ]
}
const light = { heads: opticalDefaults.heads, phase: 0, coherent: true }

it('samples separated, circular, notched and overlapping apertures with strict admission', () => {
  const layout = grid(64)
  const mask = sampleMask(layout, [line, circle])

  const at = (x: number, y: number) => mask[(y + 16) * 64 + x + 32]

  expect([at(-8, 0), at(0, 0), at(8, 0)]).toEqual([1, 0, 1])
  expect(mask.reduce((a, b) => a + b, 0)).toBe(6 * 24 + 112)
  expect(sampleMask(layout, [notch]).reduce((a, b) => a + b, 0)).toBe(192)
  expect(sampleMask(layout, [circle, circle])).toEqual(
    sampleMask(layout, [circle])
  )
  for (const bad of [
    { ...circle, radius: 0.04 },
    { ...line, x: 4 },
    // All three edges are long and the area exceeds one cell, but the
    // aperture lies entirely between two rows of sample centers.
    {
      kind: 'polygon',
      vertices: [
        { x: -2, y: 0 },
        { x: 2, y: 0 },
        { x: 0, y: 0.03 }
      ]
    },
    {
      kind: 'polygon',
      vertices: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
        { x: 1, y: 0 }
      ]
    },
    {
      kind: 'polygon',
      vertices: [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 1, y: 1 }
      ]
    }
  ]) {
    expect(validMask([bad], layout.pitch)).toBe(false)
  }

  const triangle: Aperture = {
    kind: 'polygon',
    vertices: [
      { x: -1, y: -1 },
      { x: 1, y: -1 },
      { x: -1, y: 1 }
    ]
  }
  const triangleCells = sampleMask(layout, [triangle])

  for (let i = 0; i < layout.size; i++) {
    const x = (i % 64) - 32,
      y = Math.floor(i / 64) - 16

    expect(triangleCells[i]).toBe(Number(x >= -8 && y >= -8 && x + y + 1 < 0))
  }

  expect(validIllumination({ ...light, phase: 181 })).toBe(false)
  expect(
    validIllumination({
      ...light,
      heads: [{ ...light.heads[0], angle: 2 }, light.heads[1]]
    })
  ).toBe(false)
})

it('checks the separable image against a direct convolution and two-beam limits', () => {
  const layout = grid(64),
    mask = sampleMask(layout, [notch, circle])
  const image = imageField(layout, mask, light, spreadKernel(layout.pitch))
  const norm =
    Array.from({ length: 9 }, (_, i) => Math.exp(-0.5 * (i - 4) ** 2)).reduce(
      (a, b) => a + b,
      0
    ) ** 2
  let largestError = 0

  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 64; x++) {
      let expected = 0

      for (let j = Math.max(0, y - 4); j <= Math.min(y + 4, 31); j++) {
        for (let i = Math.max(0, x - 4); i <= Math.min(x + 4, 63); i++) {
          if (mask[j * 64 + i]) {
            expected +=
              (Math.exp(-0.5 * ((i - x) ** 2 + (j - y) ** 2)) *
                incident(light, (i - 31.5) / 8)) /
              norm
          }
        }
      }

      largestError = Math.max(
        largestError,
        Math.abs(expected - image[y * 64 + x])
      )
    }
  }

  expect(largestError).toBeLessThan(1e-9)
  expect(incident({ ...light, phase: 180 }, 0)).toBeCloseTo(0, 9)
  expect(incident(light, 0)).toBeCloseTo(
    2 * incident({ ...light, coherent: false }, 0),
    9
  )
  const mirrored = imageField(
    layout,
    sampleMask(layout, [{ ...circle, x: 0 }]),
    light,
    spreadKernel(layout.pitch)
  )

  for (let i = 0; i < mirrored.length; i++) {
    expect(mirrored[i]).toBeCloseTo(mirrored[mirrored.length - 1 - i], 9)
  }

  const shifted = { ...light, heads: structuredClone(light.heads) }

  shifted.heads[0].x += 0.5
  expect(incident(shifted, 0)).not.toBeCloseTo(incident(light, 0), 6)
})

it('refines the mask contour, depth integration and time partition independently', () => {
  let last = Infinity

  for (const columns of [64, 128, 256] as const) {
    const g = grid(columns)
    const aperture = sampleMask(g, [{ ...line, x: 0, width: 1.174 }])
    const row = aperture.slice(g.size / 2, g.size / 2 + columns)
    const error = Math.abs(row.lastIndexOf(1) * g.pitch + g.pitch - 4 - 0.587)

    expect(error).toBeLessThan(last)
    expect(error).toBeLessThanOrEqual(2 * g.pitch)
    last = error
  }

  const depth = optics.thickness

  expect(developerTime(0, depth)).toBeCloseTo(depth / optics.darkRate, 10)
  expect(developerTime(1e5, depth)).toBeCloseTo(depth / optics.clearRate, 10)
  const reference = developerTime(24, depth, 2048)

  last = Infinity
  for (const n of [4, 8, 16]) {
    const error = Math.abs(developerTime(24, depth, n) - reference) / reference

    expect(error).toBeLessThan(0.01)
    expect(error).toBeLessThan(last)
    last = error
  }

  const power = 8

  for (const steps of [1, 4, 32]) {
    const remaining =
      Math.exp((-0.065 * power * 3 * Math.exp(-0.18 * depth)) / steps) ** steps

    expect(1 - conversion(24, depth)).toBeCloseTo(remaining, 10)
  }

  expect(breakthrough(new Float64Array([0, 8]), 3)[1]).toBeCloseTo(reference, 3)
})

it('converges to a developed edge from independent continuous illumination and depth integration', () => {
  // Normal incidence, two identical coherent heads. Integrate a continuous
  // centered strip without using the sampled beam or development functions.
  const b = (8 * 0.365) / (Math.PI * 2.2 ** 2)
  const head = { x: 0, height: 8, angle: 0, irradiance: 4 }

  const incidentAt = (x: number) =>
    (16 / Math.sqrt(1 + b * b)) *
    Math.exp((-2 * x * x) / (2.2 ** 2 * (1 + b * b)))

  const width = 0.125

  function continuous(x: number) {
    let sum = 0,
      weight = 0

    for (let i = 0; i < 8192; i++) {
      const dx = (i + 0.5) / 8192 - 0.5
      const w = Math.exp(-0.5 * (dx / width) ** 2)

      weight += w
      if (Math.abs(x + dx) < 1) {
        sum += w * incidentAt(x + dx)
      }
    }

    return sum / weight
  }

  function zero(fn: (x: number) => number, lower: number, upper: number) {
    for (let i = 0; i < 32; i++) {
      const m = (lower + upper) / 2

      if (fn(m) > 0) {
        lower = m
      } else {
        upper = m
      }
    }

    return (lower + upper) / 2
  }

  const threshold = zero(
    (power) => {
      let time = 0

      for (let i = 0; i < 2048; i++) {
        const fraction =
          1 -
          Math.exp(
            -0.065 * 4 * power * Math.exp((-0.18 * 0.8 * (i + 0.5)) / 2048)
          )

        time += 0.8 / 2048 / (0.008 + 0.332 * fraction * fraction)
      }

      return time - 4
    },
    0,
    16
  )
  const reference = zero((x) => continuous(x) - threshold, 0.75, 1.25)

  expect(reference).toBeCloseTo(0.994, 3)
  let previous = Infinity

  for (const columns of [64, 128, 256] as const) {
    const g = grid(columns)
    const mask = sampleMask(g, [{ ...line, x: 0, width: 2 }])
    const field = imageField(
      g,
      mask,
      { ...light, heads: [head, head] },
      spreadKernel(g.pitch)
    )
    const arrival = breakthrough(field, 4)
    const middle = g.size / 2 + columns / 2
    let edge = middle

    while (arrival[edge] <= 4) {
      edge++
    }

    const alpha =
      (field[edge - 1] - threshold) / (field[edge - 1] - field[edge])
    const interpolated = (edge - middle - 0.5 + alpha) * g.pitch
    const error = Math.abs(interpolated - reference)

    expect(error).toBeLessThan(previous)
    expect(Math.abs((edge - middle) * g.pitch - reference)).toBeLessThan(
      2 * g.pitch
    )
    previous = error
  }
})
