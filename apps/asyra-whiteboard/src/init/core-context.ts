import initialCore, { type Core } from '@asyra/core'
let current: Core = initialCore
let barrier = Promise.resolve()

export const getCore = () => current

export const waitForCore = () => barrier

export function retireCore(before: () => Promise<void>): Promise<void> {
  const retiring = current

  barrier = Promise.resolve()
    .then(before)
    .then(() => retiring.resetRuntime())
    .then((next) => {
      current = next
    })

  return barrier
}
