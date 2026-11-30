import initialCore, { type Core } from '@asyra/core'
let current: Core = initialCore
let barrier = Promise.resolve()

export const getCore = () => current

export const waitForCore = () => barrier

export function retireCore(before: () => Promise<void>): Promise<void> {
  const retiring = current

  const teardown = Promise.resolve().then(before)

  barrier = teardown
    .then(
      () => retiring.resetRuntime(),
      () => retiring.resetRuntime()
    )
    .then((next) => {
      current = next
    })

  return teardown.then(
    () => barrier,
    async (error) => {
      await barrier
      throw error
    }
  )
}
