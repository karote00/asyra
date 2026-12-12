import { expect, it, vi } from 'vitest'
import { inspectTrial } from '../pattern/search'
import { sampleStage, stages } from '../pattern/sample'
import { probeIndex } from '../pattern/material'
import { defaultStudy } from '../pattern/study'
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
