import { type StudyRun, verdict } from './search'
import { trialAt } from './study'

export function differences(run: StudyRun, index: number) {
  const current = run.trials[index]

  if (!current) {
    return []
  }

  const base = trialAt(run.source, index)

  return (sensitivity(run, index)?.tested ?? []).map(({ index: i, reason }) => {
    const trial = run.trials[i]
    const next = trialAt(run.source, i)
    let setting = 'Light pair ' + (run.source.sources.indexOf(next.source) + 1)

    if (base.exposure !== next.exposure) {
      setting = 'Exposure ' + next.exposure.toFixed(2) + ' s'
    }

    if (base.development !== next.development) {
      setting = 'Develop ' + next.development.toFixed(2) + ' s'
    }

    if (base.etch !== next.etch) {
      setting = 'Etch ' + next.etch.toFixed(2) + ' s'
    }

    return {
      index: i,
      setting,
      reason,
      lateralNm: trial.lateralNm - current.lateralNm,
      widthUm:
        trial.minWidthUm === null || current.minWidthUm === null
          ? null
          : trial.minWidthUm - current.minWidthUm
    }
  })
}

// A sampled one-at-a-time neighborhood. Never infer a continuous margin
// or treat unfinished trials as failures.
export function sensitivity(run: StudyRun, index: number) {
  if (run.outcome !== 'complete') {
    return null
  }

  const { source, trials } = run
  const current = trialAt(source, index)
  const variants = new Set<number>()
  let stride = 1

  for (const [times, value] of [
    [source.etchSeconds, current.etch],
    [source.developmentSeconds, current.development],
    [source.exposureSeconds, current.exposure]
  ] as const) {
    const ordered = [...times].sort((a, b) => a - b)
    const position = ordered.indexOf(value)

    for (const adjacent of [ordered[position - 1], ordered[position + 1]]) {
      if (adjacent !== undefined) {
        variants.add(
          index + (times.indexOf(adjacent) - times.indexOf(value)) * stride
        )
      }
    }

    stride *= times.length
  }

  for (let i = index % stride; i < trials.length; i += stride) {
    if (i !== index) {
      variants.add(i)
    }
  }

  const tested = [...variants].map((i) => ({
    index: i,
    reason: verdict(trials[i], source)
  }))

  return {
    tested,
    passing: tested.filter((t) => t.reason === 'Within limits').length
  }
}
