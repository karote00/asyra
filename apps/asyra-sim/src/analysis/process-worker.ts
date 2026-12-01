export class ProcessWorker<
  Input,
  Result extends { id: string; source: Input }
> {
  private cancel: (() => void) | null = null

  private closed = false

  constructor(
    private readonly allocate: () => Worker,
    private readonly validInput: (input: unknown) => input is Input,
    private readonly validResult: (result: unknown) => result is Result,
    private readonly label: string
  ) {}

  get running() {
    return this.cancel !== null
  }

  async run(input: Input, signal: AbortSignal): Promise<Result> {
    if (this.closed || this.running || !this.validInput(input)) {
      throw new Error(`${this.label} unavailable or invalid`)
    }

    signal.throwIfAborted()
    const source = structuredClone(input),
      id = crypto.randomUUID()
    const started = performance.now(),
      worker = this.allocate()

    return new Promise((resolve, reject) => {
      let settled = false

      const finish = (error?: string, run?: Result) => {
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

      const abort = () => finish(`${this.label} cancelled`)

      const timer = setTimeout(() => finish(`${this.label} timed out`), 30000)

      this.cancel = abort
      signal.addEventListener('abort', abort, { once: true })
      worker.onmessage = ({ data }) => {
        if (settled) {
          return
        }

        if (performance.now() - started >= 30000) {
          return finish(`${this.label} timed out`)
        }

        if (
          this.validResult(data?.run) &&
          data.run.id === id &&
          JSON.stringify(data.run.source) === JSON.stringify(source)
        ) {
          finish(undefined, data.run)
        } else {
          finish(`Invalid ${this.label} result`)
        }
      }

      worker.onerror = worker.onmessageerror = () =>
        finish(`${this.label} Worker failed`)
      try {
        worker.postMessage({ source, id })
      } catch {
        finish(`Could not start ${this.label}`)
      }
    })
  }

  dispose() {
    this.closed = true
    this.cancel?.()
  }
}
