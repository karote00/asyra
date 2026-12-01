import {
  validRecipe,
  validWaferRun,
  type WaferRecipe,
  type WaferRun
} from './process'

export class WaferRunner {
  private cancel: (() => void) | null = null

  private closed = false

  constructor(
    private readonly allocate: () => Worker = () =>
      new Worker(new URL('./wafer.worker.ts', import.meta.url), {
        type: 'module'
      })
  ) {}

  get running() {
    return this.cancel !== null
  }

  async run(input: WaferRecipe, signal: AbortSignal): Promise<WaferRun> {
    if (this.closed || this.running || !validRecipe(input)) {
      throw new Error('Wafer process unavailable or invalid')
    }

    signal.throwIfAborted()
    const source = structuredClone(input),
      id = crypto.randomUUID()
    const started = performance.now(),
      worker = this.allocate()

    return new Promise((resolve, reject) => {
      let settled = false

      const finish = (error?: string, run?: WaferRun) => {
        if (settled) {
          return
        }

        settled = true
        this.cancel = null
        signal.removeEventListener('abort', abort)
        clearTimeout(timer)
        worker.onmessage = worker.onerror = worker.onmessageerror = null
        worker.terminate()
        if (run) {
          resolve(run)
        } else {
          reject(new Error(error))
        }
      }

      const abort = () => finish('Wafer etch cancelled')

      const timer = setTimeout(() => finish('Wafer etch timed out'), 30000)

      this.cancel = abort
      signal.addEventListener('abort', abort, { once: true })
      worker.onmessage = ({ data }) => {
        if (settled) {
          return
        }

        if (performance.now() - started >= 30000) {
          return finish('Wafer etch timed out')
        }

        if (
          validWaferRun(data?.run) &&
          data.run.id === id &&
          JSON.stringify(data.run.source) === JSON.stringify(source)
        ) {
          finish(undefined, data.run)
        } else {
          finish('Invalid wafer process result')
        }
      }

      worker.onerror = worker.onmessageerror = () =>
        finish('Wafer process Worker failed')
      try {
        worker.postMessage({ source, id })
      } catch {
        finish('Could not start wafer process')
      }
    })
  }

  dispose() {
    this.closed = true
    this.cancel?.()
  }
}
