import { subscribeToDiagnosticCounters } from '@asyra/utils'

export { subscribeToEventBatches } from '@asyra/reactive-events'

declare global {
  interface Window {
    renderCounters: {
      elementUpdates: number
      fieldUpdates: number
      fieldSubmissions: number
    }
  }
}

// This module is loaded only by Playwright. The renderer and UI Context already
// emit these counters, independently of how the App implements its views.
const counters = {
  elementUpdates: 0,
  fieldUpdates: 0,
  fieldSubmissions: 0
}

window.renderCounters = counters
const release = subscribeToDiagnosticCounters((key, value) => {
  if (
    key === 'computed-mirror-batch-apply-count' ||
    key === 'computed-mirror-patch-apply-count'
  ) {
    counters.elementUpdates += value
  } else if (key === 'computed-mirror-staged-change-count') {
    counters.fieldUpdates += value
  } else if (key === 'render-projection-field-submission') {
    counters.fieldSubmissions += value
  }
})

window.addEventListener('pagehide', release, { once: true })
