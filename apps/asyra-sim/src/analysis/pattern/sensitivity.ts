import { type StudyRun, verdict } from './search'
import { trialAt } from './study'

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
