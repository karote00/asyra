interface JobProgress<Result> {
  append(data: unknown): boolean
  interrupt(cause: 'cancelled' | 'deadline'): Result
}

export class ProcessWorker<
  Input,
  Result extends { id: string; source: Input }
> {
  private cancel: (() => void) | null = null

  private idle: Worker | null = null

  private closed = false

  constructor(
    private readonly allocate: () => Worker,
    private readonly validInput: (input: unknown) => input is Input,
    private readonly validResult: (result: unknown) => result is Result,
    private readonly label: string,
    private readonly options?: { reuse: boolean }
  ) {}

  get running() {
    return this.cancel !== null
  }

  async run(
    input: Input,
    signal: AbortSignal,
    progress?: (source: Input, id: string) => JobProgress<Result>
  ): Promise<Result> {
    if (this.closed || this.running || !this.validInput(input)) {
      throw new Error(`${this.label} unavailable or invalid`)
    }

    signal.throwIfAborted()
    const source = structuredClone(input),
      id = crypto.randomUUID()
    const partial = progress?.(source, id)
    const started = performance.now(),
      worker = this.idle ?? this.allocate()

    this.idle = null

    return new Promise((resolve, reject) => {
      let settled = false

      const finish = (error?: string, run?: Result, reusable = false) => {
        if (settled) {
          return
        }

        settled = true
        this.cancel = null
        signal.removeEventListener('abort', abort)
        clearTimeout(timer)
        worker.onmessage = worker.onerror = worker.onmessageerror = null
        if (reusable && this.options?.reuse && !this.closed) {
          this.idle = worker
        } else {
          worker.terminate()
        }

        if (run) {
          resolve(run)
        } else {
          reject(new Error(error))
        }
      }

      const interrupt = (cause: 'cancelled' | 'deadline') => {
        if (partial) {
          return finish(undefined, partial.interrupt(cause))
        }

        finish(
          `${this.label} ${cause === 'cancelled' ? 'cancelled' : 'timed out'}`
        )
      }

      const abort = () => interrupt('cancelled')

      const timer = setTimeout(() => interrupt('deadline'), 30000)

      this.cancel = abort
      signal.addEventListener('abort', abort, { once: true })
      worker.onmessage = ({ data }) => {
        if (settled) {
          return
        }

        if (performance.now() - started >= 30000) {
          return interrupt('deadline')
        }

        if (data?.id === id && partial && data.progress) {
          if (!partial.append(data.progress)) {
            finish(`Invalid ${this.label} progress`)
          }

          return
        }

        if (
          this.validResult(data?.run) &&
          data.run.id === id &&
          JSON.stringify(data.run.source) === JSON.stringify(source)
        ) {
          finish(undefined, data.run, true)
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
    this.idle?.terminate()
    this.idle = null
    this.cancel?.()
  }
}
