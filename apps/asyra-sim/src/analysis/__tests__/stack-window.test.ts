import { it, expect, vi } from 'vitest'
import {
  enumerate,
  rank,
  inspectTrial,
  validStudyRun,
  type StudyRun
} from '../pattern/search'
import { contactStudy } from '../pattern/study'
import * as image from '../pattern/image'
import { StudyFields } from '../pattern/reuse'

function required<T>(v: T | undefined | null): T {
  if (v == null) {
    throw Error('Expected a completed contact trial')
  }

  return v
}

it('matches independent site and corner counts and ranks complete windows only', () => {
  const source = contactStudy()
  const trials = Array.from(enumerate(source))
  const run: StudyRun = { id: 'aligned', source, trials, outcome: 'complete' }
  const { best } = rank(run)

  expect(best).not.toBeNull()
  expect(
    rank({ ...run, outcome: 'deadline', trials: trials.slice(0, 8) }).best
  ).toBeNull()
  expect(
    trials.some(
      (t) =>
        required(t.score).yieldFraction > 0 &&
        required(t.score).yieldFraction < 1
    )
  ).toBe(true)
  for (const [index, trial] of trials.entries()) {
    const detail = inspectTrial(source, index)

    expect(detail.trial).toEqual(trial)
    const { recipe, layout, sites, contact } = detail
    const { pitch, columns } = layout
    const counts: number[] = []

    for (const dose of [0.92, 1, 1.08]) {
      const clear = image.breakthrough(detail.intensity, dose * recipe.exposure)

      for (const rate of [0.94, 1, 1.06]) {
        const good = sites.filter((site) => {
          const speed = (site.travelNm * rate) / 60
          const travel = speed * 345
          const spare = speed * recipe.etch - 250

          if (travel > 650 || spare < 0) {
            return false
          }

          return [source.probe, ...source.stack.probes].every((p) => {
            const i =
              Math.floor((p.y + 2) / pitch) * columns +
              Math.floor((p.x + 4) / pitch)

            const open = (j: number) =>
              clear[j] <= 5 &&
              Math.max(0, 500 - spare) ** 2 +
                (required(contact).first.distance[j] * 1000) ** 2 <=
                travel ** 2

            if (!open(i)) {
              return false
            }

            let l = i,
              r = i

            while (open(l - 1)) {
              l--
            }

            while (open(r + 1)) {
              r++
            }

            return (
              Math.abs((r - l + 1) * pitch - source.widthUm) <=
              source.toleranceUm
            )
          })
        })

        counts.push(good.length / sites.length)
      }
    }

    const weighted =
      counts.reduce((s, n, i) => s + n * [1, 2, 1, 2, 4, 2, 1, 2, 1][i], 0) / 16

    expect(required(trial.score).yieldFraction).toBeCloseTo(weighted, 12)
    expect(required(trial.score).nominal).toBe(counts[4])
    expect(required(trial.score).worst).toBe(Math.min(...counts))
    expect(
      required(contact).map.reduce((sum, m) => sum + m.passing, 0) /
        sites.length
    ).toBeCloseTo(weighted)
  }

  expect(required(trials[required(best)].score).yieldFraction).toBe(
    Math.max(
      ...trials
        .filter((t) => required(t.score).nominal === 1)
        .map((t) => required(t.score).yieldFraction)
    )
  )
  source.stack.distribution = 'uniform'
  source.stack.dosePercent = 0
  source.variationPercent = 0
  for (const trial of enumerate(source)) {
    const score = required(trial.score)

    expect(score.yieldFraction).toBe(score.nominal)
    expect(score.worst).toBe(score.nominal)
    expect(score.doseImpact + score.rateImpact).toBe(0)
  }

  source.stack.offset.x = 1
  expect(rank({ ...run, trials: [...enumerate(source)] }).best).toBeNull()
})
it('shares optical fields across etch choices and rejects malformed retained evidence', () => {
  const source = contactStudy()
  const cache = new StudyFields()
  const field = vi.spyOn(image, 'imageField'),
    dose = vi.spyOn(image, 'breakthrough')

  try {
    const trials = [...enumerate(source, cache)]

    expect(field).toHaveBeenCalledTimes(2)
    expect(dose).toHaveBeenCalledTimes(10)
    const run = { id: 'sample', source, trials, outcome: 'complete' }

    expect(validStudyRun(JSON.parse(JSON.stringify(run)))).toBe(true)
    source.etchSeconds = [180, 220]
    Array.from(enumerate(source, cache))
    expect(field).toHaveBeenCalledTimes(3)
    source.stack.offset.x = 0.5
    Array.from(enumerate(source, cache))
    expect(field).toHaveBeenCalledTimes(5)
    source.etchSeconds = [160, 145, 180, 200]
    required(trials[0].score).yieldFraction = 1.1
    expect(validStudyRun(run)).toBe(false)
    delete trials[0].score
    expect(validStudyRun(run)).toBe(false)
    dose.mockClear()
    const selected = inspectTrial(source, 0)

    expect(dose).toHaveBeenCalledTimes(4)
    const other = inspectTrial(source, 1, selected)

    expect(other.trial).toEqual([...enumerate(source, cache)][1])
    // Only the first pass was solved again by the separate worker search.
    expect(dose).toHaveBeenCalledTimes(5)
    const updated = structuredClone(source)

    updated.stack.dosePercent = 3
    inspectTrial(updated, 1, other)
    expect(dose).toHaveBeenCalledTimes(7)
  } finally {
    vi.restoreAllMocks()
  }
})
