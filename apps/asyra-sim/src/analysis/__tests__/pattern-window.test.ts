import { expect, it, vi } from 'vitest'
import { defaultStudy } from '../pattern/study'
import {
  enumerate,
  rank,
  verdict,
  inspectTrial,
  type StudyRun
} from '../pattern/search'
import { sensitivity } from '../pattern/sensitivity'
import { StudyFields } from '../pattern/reuse'
import * as image from '../pattern/image'
import * as material from '../pattern/material'
import * as geometry from '../pattern/mask'

it('identifies a unique feasible trial in 1000 combinations and its sampled sensitivity', () => {
  const source = structuredClone(defaultStudy)
  const head = { x: 0, height: 8, angle: 0, irradiance: 8 }

  source.sources = [{ heads: [head, head], coherent: true, phase: 0 }]
  source.columns = 64
  source.apertures = [{ kind: 'rectangle', x: 0, y: 0, width: 1, height: 2 }]
  source.probe = { x: 0, y: 0 }
  source.widthUm = 1
  source.variationPercent = 0
  source.substrate.edgeRate = 100
  const short = Array.from({ length: 9 }, (_, i) => i / 10)

  source.exposureSeconds = [...short.map((v) => v / 2), 3]
  source.developmentSeconds = [...short, 4]
  source.etchSeconds = [300, ...short.map((v) => 270 + v * 30)]
  // At most 0.8 s cannot clear at 0.34 µm/s. At 0.4 s exposure even
  // peak illumination cannot develop in 4 s. Only 300 s reaches silicon.
  const cache = new StudyFields()
  const mask = vi.spyOn(geometry, 'sampleMask')
  const optics = vi.spyOn(image, 'imageField')
  const arrival = vi.spyOn(image, 'breakthrough')
  const transfer = vi.spyOn(material, 'openingDistance')

  try {
    const trials = Array.from(enumerate(source, cache))
    const run: StudyRun = { source, id: 'unique', outcome: 'complete', trials }

    expect(trials).toHaveLength(1000)
    expect(rank(run)).toEqual({ feasible: [990], best: 990 })
    expect(sensitivity(run, 990)).toEqual({
      passing: 0,
      tested: [
        { index: 999, reason: 'Oxide remains' },
        { index: 980, reason: 'Resist remains' },
        { index: 890, reason: 'Resist remains' }
      ]
    })
    expect(
      sensitivity({ ...run, outcome: 'deadline', trials: [] }, 0)
    ).toBeNull()
    const etch = { ...source, etchSeconds: [300, 305] }
    const edited = Array.from(enumerate(etch, cache))

    expect(edited[198]).toEqual(trials[990])
    expect(edited[199].lateralNm).toBeGreaterThan(edited[198].lateralNm)
    expect(mask).toHaveBeenCalledTimes(1)
    expect(optics).toHaveBeenCalledTimes(1)
    expect(arrival).toHaveBeenCalledTimes(10)
    expect(transfer).toHaveBeenCalledTimes(100)
    const shifted = structuredClone(etch)

    shifted.sources[0].phase = 180
    expect(
      Array.from(enumerate(shifted, cache)).every(
        (t) => verdict(t, shifted) === 'Resist remains'
      )
    ).toBe(true)
    expect(optics).toHaveBeenCalledTimes(2)
    const changed = structuredClone(etch)

    changed.apertures = [{ kind: 'circle', x: 0, y: 0, radius: 0.625 }]
    Array.from(enumerate(changed, cache))
    expect(mask).toHaveBeenCalledTimes(2)
    expect(optics).toHaveBeenCalledTimes(3)
    // 0.80 s can open the center while the edges remain covered.
    const marginal = inspectTrial({ ...source, exposureSeconds: [0.8] }, 90)

    expect(marginal.trial.openCells).toBeGreaterThan(0)
    expect(verdict(marginal.trial, source)).toBe('Width outside tolerance')
    const before = inspectTrial(etch, 198)
    const after = inspectTrial(etch, 199, before)

    expect(after.distance).toBe(before.distance)
    expect(after.trial).toEqual(edited[199])
    expect(inspectTrial(changed, 199, after).intensity).not.toBe(
      before.intensity
    )
  } finally {
    vi.restoreAllMocks()
  }
})
