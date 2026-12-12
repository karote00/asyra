import { expect, it, vi } from 'vitest'
import { inspectTrial } from '../pattern/search'
import { sampleStage, stages } from '../pattern/sample'
import { probeIndex } from '../pattern/material'
import { defaultStudy } from '../pattern/study'
import * as resist from '../pattern/resist'
import * as optics from '../pattern/image'
import * as material from '../pattern/material'

it('preserves the mask, development front and oxide at every stage boundary', () => {
  const source = structuredClone(defaultStudy)
  const head = { x: 0, height: 8, angle: 0, irradiance: 10 }

  source.sources = [{ heads: [head, head], coherent: true, phase: 0 }]
  source.apertures = [
    { kind: 'circle', x: 0.8, y: 0, radius: 0.45 },
    {
      kind: 'polygon',
      vertices: [
        { x: -1.5, y: -1 },
        { x: -0.25, y: -1 },
        { x: -0.25, y: 0 },
        { x: -0.75, y: 0 },
        { x: -0.75, y: 1 },
        { x: -1.5, y: 1 }
      ]
    }
  ]
  const image = vi.spyOn(optics, 'imageField')
  const dose = vi.spyOn(optics, 'breakthrough')
  const transfer = vi.spyOn(material, 'openingDistance')

  try {
    const detail = inspectTrial(
      {
        ...source,
        exposureSeconds: [4],
        developmentSeconds: [5],
        etchSeconds: [350]
      },
      0
    )
    const center = detail.sites.findIndex((s) => !s.x && !s.y)

    const at = (x: number, y: number) => probeIndex(detail.layout, { x, y })

    const p = at(0.8, 0)
    const solid = at(2, 1)

    expect(detail.distance[p]).toBe(0)
    expect(detail.distance[at(-0.55, -0.5)]).toBe(0)
    expect(detail.distance[at(-0.4, 0.7)]).toBeGreaterThan(0)
    const start = sampleStage(detail, 'Expose', 0, center)

    expect(start.conversionAt(p)).toBe(0)
    expect(start.resistUm(p)).toBe(0.8)
    for (let j = 1; j < stages.length; j++) {
      const before = sampleStage(detail, stages[j - 1], 1, center)
      const after = sampleStage(detail, stages[j], 0, center)
      let error = 0

      for (let i = 0; i < detail.layout.size; i++) {
        error = Math.max(
          error,
          Math.abs(before.resistUm(i) - after.resistUm(i)),
          Math.abs(before.oxideNm(i) - after.oxideNm(i)),
          Math.abs(before.doseAt(i) - after.doseAt(i))
        )
      }

      expect(error).toBe(0)
    }

    let last = 0.8

    for (let frame = 0; frame <= 60; frame++) {
      const state = sampleStage(detail, 'Develop', frame / 60, center)

      expect(state.resistUm(p)).toBeLessThanOrEqual(last)
      expect(state.oxideNm(p)).toBe(500)
      last = state.resistUm(p)
    }

    expect(last).toBe(0)
    const half = sampleStage(detail, 'Wet etch', 0.5, center)

    expect(half.oxideNm(p)).toBeCloseTo(500 - (350 * 100) / 120, 9)
    expect(half.resistUm(solid)).toBeCloseTo(0.76, 9)
    const final = sampleStage(detail, 'Strip', 1, center)

    expect(final.oxideNm(p)).toBe(0)
    expect(final.oxideNm(solid)).toBe(500)
    expect(final.resistUm(solid)).toBe(0)
    for (const fn of [image, dose, transfer]) {
      expect(fn).toHaveBeenCalledTimes(1)
    }
  } finally {
    vi.restoreAllMocks()
  }
})

it('removes wet resist from the top, hole walls and undercut while preserving every oxide cell', () => {
  const detail = inspectTrial(defaultStudy, 0)
  const { layout } = detail
  const center = detail.sites.findIndex((s) => !s.x && !s.y)
  const side = probeIndex(layout, { x: -0.25, y: 0 })
  const supported = probeIndex(layout, { x: -2, y: 0 })
  const rinse = sampleStage(detail, 'Rinse', 1, center)

  const wet = (fraction: number) =>
    sampleStage(detail, 'Strip', fraction, center)

  const depth = rinse.resistUm(supported)
  const quarter = wet(0.25)

  expect(rinse.oxideNm(side)).toBe(0)
  expect(rinse.resistUm(side)).toBeGreaterThan(depth / 2)
  expect(quarter.resistUm(side)).toBeCloseTo(
    rinse.resistUm(side) - depth / 2,
    10
  )
  expect(quarter.resistBaseUm(side)).toBeCloseTo(depth / 4, 10)
  expect(quarter.resistUm(supported)).toBeCloseTo(depth * 0.75, 10)
  expect(quarter.resistBaseUm(supported)).toBe(0)
  expect(wet(0.5).resistUm(side)).toBe(0)

  // With a very short etch the same sidewall has solid support.
  // A front through the cell center leaves half its vertical volume.
  const brief = inspectTrial({ ...defaultStudy, etchSeconds: [1] }, 0, detail)
  const radius = 4.5 * layout.pitch
  const wall = sampleStage(brief, 'Strip', radius / depth, center)

  expect(wall.oxideNm(side)).toBe(defaultStudy.substrate.oxideNm)
  expect(wall.resistUm(side)).toBeCloseTo(
    (rinse.resistUm(side) - radius) / 2,
    10
  )
  expect(
    sampleStage(brief, 'Strip', (5 * layout.pitch) / depth, center).resistUm(
      side
    )
  ).toBe(0)

  const intact = inspectTrial({ ...defaultStudy, exposureSeconds: [0] }, 0)
  const half = sampleStage(intact, 'Strip', 0.5, center)
  const stop = sampleStage(intact, 'Rinse', 1, center)

  expect(half.resistUm(0)).toBeCloseTo(stop.resistUm(0) / 2, 10)
  expect(half.resistBaseUm(0)).toBe(0)
  const heights = new Float64Array(layout.size)
  const bottom = new Float64Array(layout.size)
  const frozenOxide = Float64Array.from(
    heights,
    (_, i) => rinse.oxideNm(i) / 1000
  )
  const previous = Float64Array.from({ length: layout.size }, (_, i) =>
    rinse.resistUm(i)
  )

  for (const fraction of [0, 0.1, 0.25, 0.5, 0.75, 0.99, 1]) {
    const state = wet(fraction)

    state.fillResist(heights, bottom, frozenOxide)
    let mismatch = 0

    for (let i = 0; i < layout.size; i++) {
      const h = state.resistUm(i)

      if (
        h < 0 ||
        h > previous[i] ||
        !Number.isFinite(h) ||
        state.oxideNm(i) !== rinse.oxideNm(i)
      ) {
        mismatch++
      }

      if (
        heights[i] !== h ||
        bottom[i] !== (h > 0 ? state.resistBaseUm(i) : 0)
      ) {
        mismatch++
      }

      previous[i] = h
    }

    expect(mismatch).toBe(0)
  }

  expect(previous.every((h) => h === 0)).toBe(true)
  expect(wet(0.25).resistUm(side)).toBe(quarter.resistUm(side))
})

it('reuses the developed film for replay and invalidates it with exposure or development', () => {
  const build = vi.spyOn(resist, 'developedFilm')

  try {
    const a = inspectTrial(defaultStudy, 0)

    expect(a.developed).toBeDefined()
    const b = inspectTrial(defaultStudy, 1, a)

    expect(b.developed).toBe(a.developed)
    for (const fraction of [0, 0.3, 0.5, 1, 0.2]) {
      sampleStage(b, 'Strip', fraction, 1).resistUm(0)
    }

    expect(build).toHaveBeenCalledTimes(1)
    const next = inspectTrial(defaultStudy, 3, b)

    expect(next.developed).not.toBe(a.developed)
    const changed = inspectTrial(defaultStudy, 9, a)

    expect(changed.developed).not.toBe(a.developed)
    expect(build).toHaveBeenCalledTimes(3)
  } finally {
    build.mockRestore()
  }
})
