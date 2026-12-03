import initialCore, { type Core } from '@asyra/core'
let current: Core = initialCore
let barrier = Promise.resolve()

export const getCore = () => current

export const waitForCore = () => barrier

export function retireCore(starting?: Promise<void>): Promise<void> {
  const retiring = current

  barrier = Promise.resolve(starting)
    .then(() => retiring.resetRuntime())
    .then((next) => {
      current = next
    })
    .catch((failure: unknown) => {
      const error = failure as Error & { cause?: unknown }
      const cause =
        error.cause !== null &&
        typeof error.cause === 'object' &&
        'message' in error.cause &&
        typeof error.cause.message === 'string'
          ? `: ${error.cause.message}`
          : ''

      throw new Error(`Board teardown failed: ${error.message}${cause}`, {
        cause: failure
      })
    })

  return barrier
}
