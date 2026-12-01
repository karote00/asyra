import {
  validEtchingInput,
  type EtchingInput,
  type EtchingSlice
} from './model'
import { sliceCount, validEtchingSlice, type EtchingRun } from './result'

export class EtchingInterruption extends Error {
  constructor(
    message: string,
    readonly partial: readonly EtchingSlice[]
  ) {
    super(message)
  }
}
export class EtchingRunner {
  private retire: (() => void) | null = null

  private closed = false

  constructor(
    private readonly allocate: () => Worker = () =>
      new Worker(new URL('./etching.worker.ts', import.meta.url), {
        type: 'module'
      })
  ) {}

  get running() {
    return this.retire !== null
  }

  async run(
    input: EtchingInput,
    signal: AbortSignal,
    deadlineMs = 30000
  ): Promise<EtchingRun> {
    if (
      !validEtchingInput(input) ||
      !Number.isFinite(deadlineMs) ||
      deadlineMs <= 0 ||
      deadlineMs > 120000
    ) {
      throw new Error('Invalid etching input or deadline')
    }

    if (this.closed || this.retire) {
      throw new Error('Etching runner unavailable')
    }

    signal.throwIfAborted()
    const source = structuredClone(input),
      start = performance.now(),
      id = crypto.randomUUID()
    const worker = this.allocate()

    return new Promise((resolve, reject) => {
      const slices: EtchingSlice[] = []
      let bytes = 0,
        finished = false

      const finish = (error?: string, run?: EtchingRun) => {
        if (finished) {
          return
        }

        finished = true
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        this.retire = null
        worker.onmessage = worker.onerror = worker.onmessageerror = null
        worker.terminate()
        if (run) {
          resolve(run)
        } else {
          reject(new EtchingInterruption(error ?? 'Etching failed', slices))
        }
      }

      const cancel = () => finish('Etching cancelled')

      const timer = setTimeout(
        () => finish('Etching timed out'),
        Math.max(0, deadlineMs - (performance.now() - start))
      )

      this.retire = cancel
      signal.addEventListener('abort', cancel, { once: true })
      worker.onerror = () => finish('Etching Worker failed')
      worker.onmessageerror = () => finish('Unreadable etching Worker message')
      worker.onmessage = ({ data }) => {
        if (finished) {
          return
        }

        if (performance.now() - start >= deadlineMs) {
          return finish('Etching timed out')
        }

        if (
          data?.kind === 'slice' &&
          slices.length < sliceCount(source) &&
          validEtchingSlice(data.slice, source, slices.length)
        ) {
          slices.push(data.slice)
          bytes += (data.slice.contour.length + 6) * 8

          return
        }

        if (
          data?.kind === 'complete' &&
          slices.length === sliceCount(source) &&
          data.outputBytes === bytes &&
          Number.isSafeInteger(data.workingBytes) &&
          data.workingBytes > 0 &&
          data.workingBytes <= 32768 &&
          Number.isFinite(data.elapsedMs) &&
          data.elapsedMs >= 0
        ) {
          return finish(undefined, {
            version: 1,
            id,
            source,
            slices,
            workingBytes: data.workingBytes,
            outputBytes: bytes,
            elapsedMs: data.elapsedMs
          })
        }

        finish(
          data?.kind === 'error' && typeof data.message === 'string'
            ? data.message
            : 'Invalid etching Worker result'
        )
      }

      try {
        worker.postMessage(source)
      } catch {
        finish('Etching Worker dispatch failed')
      }
    })
  }

  dispose() {
    this.closed = true
    this.retire?.()
  }
}
