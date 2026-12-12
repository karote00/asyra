import { enumerate, type StudyRun, type Trial } from './search'
import { trialCount, type PatternStudy } from './study'

import { StudyFields } from './reuse'
const fields = new StudyFields()

self.onmessage = ({ data }: { data: { id: string; source: PatternStudy } }) => {
  try {
    const { id, source } = data
    const trials: Trial[] = []
    const total = trialCount(source)
    const run: StudyRun = { id, source, trials, outcome: 'complete' }

    // Stream completed trials so terminating an in-flight study retains its prefix.
    // The final reply atomically delivers the complete ranked input.
    for (const trial of enumerate(source, fields, (evidence) => {
      run.evidence = evidence
    })) {
      trials.push(trial)
      if (trials.length < total) {
        self.postMessage({ id, progress: [trial] })
      }
    }

    self.postMessage({ run })
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'Pattern study failed'
    })
  }
}
