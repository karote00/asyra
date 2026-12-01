import { expect, it, vi } from 'vitest'
import { defineFeature, invokeFeatureTask } from '@asyra/core'
import { createSession } from '../session'

it('aborts and drains Feature work before closing providers', async () => {
  const close = vi.fn()
  const session = createSession({
    journal: {
      read: async () => ({ checkpoint: null, records: [] }),

      initialize: async () => undefined,

      append: async () => undefined,

      close
    }
  })

  await session.start(document.createElement('div'))

  let finish: () => void = () => undefined

  let signal: AbortSignal | undefined

  defineFeature('board-test-pending-work', undefined, {
    task: async (_input, context) => {
      signal = context.signal
      await new Promise<void>((resolve) => {
        finish = resolve
      })
    }
  })
  const work = invokeFeatureTask('board-test-pending-work', undefined)
  const closing = session.dispose()

  try {
    await vi.waitFor(() => expect(signal?.aborted).toBe(true))
    expect(close).not.toHaveBeenCalled()
  } finally {
    finish()
    await work.catch(() => undefined)
    await closing
  }

  expect(close).toHaveBeenCalledTimes(1)
})

it('owns pending clipboard I/O outside transactions and prevents application after close', async () => {
  const { createBoardController } = await import('../../controllers/board')

  let finish: (text: string) => void = () => undefined

  const readText = vi.fn(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve
      })
  )

  vi.stubGlobal('navigator', { clipboard: { readText } })
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const paste = controller.pasteFromClipboard()

  await vi.waitFor(() => expect(readText).toHaveBeenCalledTimes(1))
  expect(session.core.isTransactionBoundaryIdle()).toBe(true)
  let closed = false
  const closing = session.dispose().then(() => {
    closed = true
  })

  try {
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(closed).toBe(false)
  } finally {
    finish('Must not appear in a successor')
    await paste
    await closing
    vi.unstubAllGlobals()
  }

  expect(() => controller.tool('rectangle')).toThrow('disposed')
  const next = createSession()

  await next.start(document.createElement('div'))
  expect(next.projection.getIds()).toEqual([])
  await next.dispose()
})

it('drains image identity work before disposing the asset provider', async () => {
  const { Blob: NodeBlob } = await import('node:buffer')
  const { webcrypto } = await import('node:crypto')
  const { createAssets } = await import('../../assets/store')
  const { createBoardController } = await import('../../controllers/board')

  vi.stubGlobal('crypto', webcrypto)
  vi.stubGlobal('createImageBitmap', async () => ({
    width: 20,
    height: 10,
    close: vi.fn()
  }))
  const close = vi.fn()
  const assets = createAssets({
    get: async () => undefined,

    put: async () => undefined,

    close
  })
  const session = createSession({ assets })

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const blob = new NodeBlob(['image'], { type: 'image/png' }) as unknown as Blob
  const read = blob.arrayBuffer.bind(blob)

  let finish: () => void = () => undefined

  blob.arrayBuffer = vi.fn(async () => {
    await new Promise<void>((resolve) => {
      finish = resolve
    })

    return read()
  })
  const image = controller.insertImage(blob)
  const result = image.catch((error: unknown) => error)

  await vi.waitFor(() => expect(blob.arrayBuffer).toHaveBeenCalledTimes(1))
  const closing = session.dispose()

  try {
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(close).not.toHaveBeenCalled()
    expect(session.core.isTransactionBoundaryIdle()).toBe(true)
  } finally {
    finish()
    const failure = await result

    await closing
    vi.unstubAllGlobals()
    expect(failure).toMatchObject({ name: 'AbortError' })
  }

  expect(close).toHaveBeenCalledTimes(1)
})
