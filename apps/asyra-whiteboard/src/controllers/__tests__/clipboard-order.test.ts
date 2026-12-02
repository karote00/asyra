import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'

it.each([false, true])(
  'orders rapid copy/paste and retires queued I/O with its runtime: close=%s',
  async (close) => {
    let finish: () => void = () => undefined

    let text = ''
    const writeText = vi.fn(async (value: string) => {
      await new Promise<void>((resolve) => {
        finish = resolve
      })
      text = value
    })
    const readText = vi.fn(async () => text)

    vi.stubGlobal('navigator', { clipboard: { writeText, readText } })
    const session = createSession()

    await session.start(document.createElement('div'))
    const id = session.commands.create('rectangle', { text: 'Copied object' })
    const view = createBoardController(session)

    view.select([id])
    const copy = view.copyToClipboard()
    const paste = view.pasteFromClipboard()
    let closing: Promise<void> | undefined

    try {
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      expect(readText).not.toHaveBeenCalled()
      expect(session.core.isTransactionBoundaryIdle()).toBe(true)
      if (close) {
        closing = session.dispose()
      }

      finish()
      await Promise.all([copy, paste])
      if (close) {
        await closing
        expect(readText).not.toHaveBeenCalled()
        const next = createSession()

        await next.start(document.createElement('div'))
        expect(next.projection.getIds()).toEqual([])
        await next.dispose()
      } else {
        expect(readText).toHaveBeenCalledTimes(1)
        expect(session.projection.getIds()).toHaveLength(2)
        await session.undo()
        expect(session.projection.getIds()).toEqual([id])
      }
    } finally {
      finish()
      await Promise.all([copy, paste])
      await closing
      await view.dispose()
      await session.dispose()
      vi.unstubAllGlobals()
    }
  }
)
