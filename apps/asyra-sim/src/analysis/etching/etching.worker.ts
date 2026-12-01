import { etchingFront, measureSlice } from './model'
import type { EtchingInput } from './model'

self.onmessage = (event: MessageEvent<EtchingInput>) => {
  try {
    const input = event.data
    const front = etchingFront(input)
    let outputBytes = 0
    const started = performance.now()
    const count = input.duration === 0 ? 1 : input.slices

    for (let i = 0; i < count; i++) {
      const slice = measureSlice(
        front,
        input,
        (i * input.duration) / (input.slices - 1)
      )

      outputBytes += (slice.contour.length + 6) * 8
      self.postMessage({ kind: 'slice', slice })
    }

    self.postMessage({
      kind: 'complete',
      workingBytes: front.workingBytes,
      outputBytes,
      elapsedMs: performance.now() - started
    })
  } catch (error) {
    self.postMessage({
      kind: 'error',
      message:
        error instanceof Error ? error.message : 'Etching computation failed'
    })
  }
}
