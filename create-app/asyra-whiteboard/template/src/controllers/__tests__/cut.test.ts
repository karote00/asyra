import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'

it.each(['success', 'rejected', 'changed', 'readonly'])(
  'cuts only the captured unchanged objects after clipboard success: %s',
  async (scenario) => {
    let finish: () => void = () => undefined

    let reject: (error: Error) => void = () => undefined

    const writeText = vi.fn(
      () =>
        new Promise<void>((resolve, fail) => {
          finish = resolve
          reject = fail
        })
    )

    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const session = createSession()

    await session.start(document.createElement('div'))
    const first = session.commands.create('rectangle', { text: 'Original' })
    const other = session.commands.create('ellipse')
    const view = createBoardController(session)

    view.select([first])
    if (scenario === 'readonly') {
      session.setReadOnly(true)
    }

    const work = view.cutToClipboard()

    try {
      if (scenario === 'readonly') {
        await work
        expect(writeText).not.toHaveBeenCalled()
      } else {
        await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
        expect(session.core.isTransactionBoundaryIdle()).toBe(true)
        expect(session.projection.get(first)).toBeDefined()
        view.select([other])
        if (scenario === 'changed') {
          session.commands.update([first], { text: 'New edit' })
        }

        const depth = session.core.getUndoHistoryDepth()

        if (scenario === 'rejected') {
          reject(new Error('Clipboard unavailable'))
        } else {
          finish()
        }

        await work
        expect(session.projection.get(other)).toBeDefined()
        expect(session.core.getUndoHistoryDepth()).toBe(
          depth + (scenario === 'success' ? 1 : 0)
        )
        if (scenario === 'success') {
          expect(session.projection.get(first)).toBeUndefined()
          await session.undo()
          expect(session.projection.get(first)?.text).toBe('Original')
        } else {
          expect(view.get('status')).toContain('Cut failed:')
        }
      }

      if (scenario !== 'success') {
        expect(session.projection.get(first)).toBeDefined()
      }
    } finally {
      finish()
      await work
      await view.dispose()
      await session.dispose()
      vi.unstubAllGlobals()
    }
  }
)

it('preserves the clipboard when Copy or Cut has no selection', async () => {
  const writeText = vi.fn()

  vi.stubGlobal('navigator', { clipboard: { writeText } })
  const session = createSession()

  await session.start(document.createElement('div'))
  const view = createBoardController(session)

  try {
    await view.copyToClipboard()
    await view.cutToClipboard()
    expect(writeText).not.toHaveBeenCalled()
  } finally {
    await view.dispose()
    await session.dispose()
    vi.unstubAllGlobals()
  }
})

it('cuts a select-all group through Core normalized roots and restores its hierarchy', async () => {
  const writeText = vi.fn(async () => undefined)

  vi.stubGlobal('navigator', { clipboard: { writeText } })
  const session = createSession()

  await session.start(document.createElement('div'))
  const a = session.commands.create('rectangle')
  const b = session.commands.create('ellipse', { x: 300 })
  const group = session.commands.group([a, b])
  const view = createBoardController(session)

  try {
    view.selectAll()
    expect(view.get('selected')).toEqual([group])
    const depth = session.core.getUndoHistoryDepth()

    await view.cutToClipboard()
    expect(session.projection.getIds()).toHaveLength(0)
    expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
    await session.undo()
    expect(session.projection.getIds()).toHaveLength(3)
    expect(session.projection.get(a)?.parentId).toBe(group)
  } finally {
    await view.dispose()
    await session.dispose()
    vi.unstubAllGlobals()
  }
})
