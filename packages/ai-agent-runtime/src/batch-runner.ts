import type { AiActionExecutionResult } from './runtime.js'

/** The host receives only confirmed, single-use steps. It must await each in order. */
export type AiActionBatchRunner = (
  steps: readonly (() => Promise<AiActionExecutionResult>)[],
  signal: AbortSignal
) => Promise<readonly AiActionExecutionResult[]>

/** Keep permission, execution receipts and the invocation lifetime under Runtime control. */
export async function runConfirmedActions<Action>(
  actions: readonly Action[],
  execute: (action: Action) => Promise<AiActionExecutionResult>,
  signal: AbortSignal,
  runner?: AiActionBatchRunner
): Promise<readonly AiActionExecutionResult[]> {
  const completed: AiActionExecutionResult[] = []

  if (!runner) {
    for (const action of actions) {
      completed.push(await execute(action))
    }

    return Object.freeze(completed)
  }

  let closed = false
  let pending: Promise<AiActionExecutionResult> | undefined
  const steps = actions.map((action, index) => () => {
    if (closed || pending || index !== completed.length) {
      return Promise.reject(
        new Error('Confirmed actions must run once in order')
      )
    }

    // Reserve the step before invoking host code, including synchronous reentry.
    pending = Promise.resolve()
      .then(() => execute(action))
      .then(
        (result) => {
          completed.push(result)
          pending = undefined

          return result
        },
        (error) => {
          closed = true
          pending = undefined
          throw error
        }
      )

    return pending
  })

  try {
    const results = await runner(Object.freeze(steps), signal)

    if (
      completed.length !== actions.length ||
      results.length !== completed.length ||
      completed.some((result, index) => result !== results[index])
    ) {
      throw new Error(
        'The batch runner must return each execution receipt in order'
      )
    }

    return Object.freeze(completed)
  } finally {
    closed = true
    // A runner that exits early must not let an in-flight mutation escape its scope.
    if (pending) {
      await pending
    }
  }
}
