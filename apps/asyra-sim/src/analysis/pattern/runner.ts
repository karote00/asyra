import { ProcessWorker } from '../process-worker'
import { validStudy, trialCount, type PatternStudy } from './study'
import { type StudyRun, type Trial, validStudyRun, validTrial } from './search'

export class StudyRunner {
  private readonly job: ProcessWorker<PatternStudy, StudyRun>

  constructor(
    allocate = () =>
      new Worker(new URL('./study.worker.ts', import.meta.url), {
        type: 'module'
      })
  ) {
    this.job = new ProcessWorker<PatternStudy, StudyRun>(
      allocate,
      validStudy,
      validStudyRun,
      'Pattern search',
      { reuse: true }
    )
  }

  run(
    input: PatternStudy,
    signal: AbortSignal,
    onCompleted?: (count: number) => void
  ) {
    return this.job.run(input, signal, (source, id) => {
      const trials: Trial[] = []
      const count = trialCount(source)

      return {
        append(data) {
          if (
            !Array.isArray(data) ||
            !data.length ||
            trials.length + data.length >= count ||
            !Array.from(data).every((t) => validTrial(t, source))
          ) {
            return false
          }

          trials.push(...data)
          onCompleted?.(trials.length)

          return true
        },

        interrupt: (outcome) => ({ id, source, trials, outcome })
      }
    })
  }

  dispose() {
    this.job.dispose()
  }
}
