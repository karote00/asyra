import { expect, it, vi } from 'vitest'
import { createSession } from '../session'
import { getCore, waitForCore } from '../core-context'

it('surfaces cross-realm provider failure and blocks successor creation after failed cleanup', async () => {
  const { runInNewContext } = await import('node:vm')
  const failure: unknown = runInNewContext("new Error('Host close failed')")

  expect(failure).not.toBeInstanceOf(Error)
  const close = vi.fn(async () => {
    throw failure
  })
  const session = createSession({
    journal: {
      read: async () => ({ checkpoint: null, records: [] }),

      initialize: async () => undefined,

      append: async () => undefined,

      close
    }
  })

  await session.start(document.createElement('div'))
  await expect(session.dispose()).rejects.toThrow('Host close failed')
  await expect(waitForCore()).rejects.toThrow('Host close failed')
  expect(getCore()).toBe(session.core)
  expect(getCore().getRuntimeState()).toBe('failed')
  await expect(session.dispose()).rejects.toThrow('Host close failed')
  expect(close).toHaveBeenCalledTimes(1)
})
