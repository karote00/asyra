import { subscribeToEventBatches } from '@asyra/reactive-events'
import core from '../contexts'

interface EditEvent {
  type: string
  payload: unknown
}

// Record committed mutations in the real App. Ignore UI notifications and
// local computed previews. A new observation never inherits the previous edit.
let observation:
  | {
      events: EditEvent[]
      commits: number[]
      release: () => void
    }
  | undefined

export function startEditObservation(captureEvents = true) {
  observation?.release()
  const events: EditEvent[] = []
  const commits: number[] = []
  const batches =
    captureEvents &&
    subscribeToEventBatches((batch) => {
      for (const event of batch) {
        if (
          event.type === 'updateTransaction' &&
          'eventName' in event &&
          event.options?.undoable !== false
        ) {
          events.push({ type: event.eventName, payload: event.payload })
        }
      }
    })
  const release = core.subscribeToTransactionStatus((status) => {
    if (status.status === 'committed' && status.undoableChangeCount > 0) {
      commits.push(status.undoableChangeCount)
    }
  })

  observation = {
    events,
    commits,

    release: () => {
      release()
      if (batches) {
        batches.unsubscribe()
      }
    }
  }
}

export function readEditProgress() {
  if (!observation) {
    throw new Error('Missing edit observation')
  }

  return {
    commitCount: observation.commits.length,
    isIdle: core.isTransactionBoundaryIdle()
  }
}

export function takeEditObservation() {
  if (!observation) {
    throw new Error('Missing edit observation')
  }

  observation.release()
  const { events, commits } = observation

  observation = undefined

  return { events, commits }
}
