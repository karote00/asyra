import { expect, it, vi } from 'vitest'
import {
  enumerate,
  inspectTrial,
  rank,
  validStudyRun,
  verdict,
  type StudyRun
} from '../pattern/search'
import { defaultStudy, validStudy, trialAt, trialCount } from '../pattern/study'
import { StudyRunner } from '../pattern/runner'
import * as optics from '../pattern/image'
import * as geometry from '../pattern/mask'
import * as material from '../pattern/material'

it('matches independent exhaustive widths and rankings with rate uncertainty', () => {
  const source = structuredClone(defaultStudy)
  const trials = Array.from(enumerate(source))

  expect(trials).toHaveLength(27)
  const expected: { index: number; error: number }[] = []

  for (const [index, trial] of trials.entries()) {
    const detail = inspectTrial(source, index)

    expect(detail.trial).toEqual(trial)
    const { pitch, columns } = detail.layout
    const row = Math.floor((source.probe.y + 2) / pitch)
    const col = Math.floor((source.probe.x + 4) / pitch)
    const widths: number[] = []
    let worstTravel = 0

    for (const site of detail.sites) {
      for (const scale of [0.98, 1, 1.02]) {
        const radius = (site.travelNm * scale * detail.recipe.etch) / 60

        worstTravel = Math.max(worstTravel, radius)

        // Independent cross-section test uses a circle equation, enumerating all dies.
        const clear = (x: number) =>
          (1000 * detail.distance[row * columns + x]) ** 2 + 500 ** 2 <=
          radius ** 2

        let length = 0

        if (clear(col)) {
          length++
          for (let x = col - 1; x >= 0 && clear(x); x--) {
            length++
          }

          for (let x = col + 1; x < columns && clear(x); x++) {
            length++
          }
        }

        widths.push(length * pitch)
      }
    }

    expect(trial.minWidthUm).toBe(Math.min(...widths))
    expect(trial.maxWidthUm).toBe(Math.max(...widths))
    const error = Math.max(...widths.map((v) => Math.abs(v - source.widthUm)))

    if (
      worstTravel <= 600 &&
      !widths.includes(0) &&
      error <= source.toleranceUm
    ) {
      expected.push({ index, error })
    }
  }

  expect(expected.length).toBeGreaterThan(0)
  const report: StudyRun = {
    id: 'exhaustive',
    source,
    trials,
    outcome: 'complete'
  }

  expect(rank(report).feasible).toEqual(
    expected.sort((a, b) => a.error - b.error).map((v) => v.index)
  )
  expect(rank(report).best).toBe(expected[0].index)
  expect(validStudyRun(JSON.parse(JSON.stringify(report)))).toBe(true)
  const ideal = structuredClone(source)

  ideal.variationPercent = 0
  const relaxed = Array.from(enumerate(ideal))

  expect(
    trials.every(
      (trial, i) =>
        (trial.minWidthUm ?? Infinity) <= (relaxed[i].minWidthUm ?? Infinity) &&
        (trial.maxWidthUm ?? Infinity) >= (relaxed[i].maxWidthUm ?? Infinity)
    )
  ).toBe(true)
})

it('owns each intermediate once and retains completed trials on cancellation', async () => {
  const source = structuredClone(defaultStudy)

  source.sources.push({ ...source.sources[0], phase: 95 })
  const mask = vi.spyOn(geometry, 'sampleMask')
  const light = vi.spyOn(optics, 'imageField')
  const dose = vi.spyOn(optics, 'breakthrough')
  const openings = vi.spyOn(material, 'openingDistance')
  const rates = vi.spyOn(material, 'rateEnvelope')

  try {
    const results = Array.from(enumerate(source))

    expect(results).toHaveLength(54)
    expect(mask).toHaveBeenCalledTimes(1)
    expect(rates).toHaveBeenCalledTimes(1)
    expect(light).toHaveBeenCalledTimes(2)
    expect(dose).toHaveBeenCalledTimes(6)
    expect(openings).toHaveBeenCalledTimes(18)
    const changed = structuredClone(source)

    changed.apertures = [{ kind: 'circle', x: 0, y: 0, radius: 1.2 }]
    expect(Array.from(enumerate(changed))).not.toEqual(results)
    expect(mask).toHaveBeenCalledTimes(2)
    expect(dose).toHaveBeenCalledTimes(12)

    const worker = {
      postMessage: vi.fn(),
      terminate: vi.fn()
    } as unknown as Worker
    const runner = new StudyRunner(() => worker)
    const request = new AbortController()
    const pending = runner.run(source, request.signal)
    const { id } = vi.mocked(worker.postMessage).mock.calls[0][0]
    const reply = worker.onmessage

    if (!reply) {
      throw Error('Missing worker handler')
    }

    reply.call(
      worker,
      new MessageEvent('message', {
        data: { id, progress: results.slice(0, 6) }
      })
    )
    source.widthUm = 1.25
    request.abort()
    const run = await pending

    expect(run.source.widthUm).toBe(defaultStudy.widthUm)
    expect(run.trials).toEqual(results.slice(0, 6))
    expect(run.outcome).toBe('cancelled')
    expect(rank(run).best).toBeNull()
    expect(validStudyRun(run)).toBe(true)
    reply.call(
      worker,
      new MessageEvent('message', {
        data: { id, progress: results.slice(6, 9) }
      })
    )
    expect(run.trials).toHaveLength(6)
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    runner.dispose()
  } finally {
    vi.restoreAllMocks()
  }
})

it('rejects unsupported domains and distinguishes no solution from a deadline', async () => {
  const study = structuredClone(defaultStudy)

  for (const invalid of [
    { toleranceUm: 0.05 },
    { variationPercent: 100 },
    { probe: { x: 4, y: 0 } },
    { etchSeconds: [0] },
    { sources: [...study.sources, ...study.sources] },
    { columns: 192 },
    { exposureSeconds: [1, 1] },
    { developmentSeconds: [NaN] },
    { etchSeconds: Array.from({ length: 112 }, (_, i) => i + 1) },
    { substrate: { ...study.substrate, mask: [] } }
  ]) {
    expect(validStudy({ ...study, ...invalid })).toBe(false)
  }

  expect(() => trialAt(study, trialCount(study))).toThrow()
  const impossible = { ...study, lateralLimitNm: 50 }
  const trials = Array.from(enumerate(impossible))

  expect(
    rank({ source: impossible, id: 'no-solution', trials, outcome: 'complete' })
  ).toEqual({ feasible: [], best: null })
  expect(
    trials.some((t) => verdict(t, impossible) === 'Lateral limit exceeded')
  ).toBe(true)
  const dark = { ...study, exposureSeconds: [0] }

  expect(
    Array.from(enumerate(dark)).every(
      (t) => verdict(t, dark) === 'Resist remains'
    )
  ).toBe(true)
  expect(
    validStudyRun({
      source: study,
      id: 'partial',
      outcome: 'complete',
      trials: []
    })
  ).toBe(false)
  const worker = {
    postMessage: vi.fn(),
    terminate: vi.fn()
  } as unknown as Worker

  vi.useFakeTimers()
  try {
    const runner = new StudyRunner(() => worker)
    const signal = new AbortController().signal
    const pending = runner.run(study, signal)

    await expect(runner.run(study, signal)).rejects.toThrow(/unavailable/)
    vi.advanceTimersByTime(30000)
    expect(await pending).toMatchObject({ outcome: 'deadline', trials: [] })
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    runner.dispose()
  } finally {
    vi.useRealTimers()
  }
})
