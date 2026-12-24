import { expect, it } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'

it.each([false, true])(
  'Escape clears idle selection without history, readOnly=%s',
  async (readOnly) => {
    const session = createSession()

    await session.start(document.createElement('div'))
    const id = session.commands.create('rectangle', { x: 100, y: 100 })
    const view = createBoardController(session)

    try {
      view.select([id])
      session.setReadOnly(readOnly)
      const depth = session.core.getUndoHistoryDepth()

      await view.escape()
      expect(view.get('selected')).toEqual([])
      expect(session.core.getUndoHistoryDepth()).toBe(depth)
    } finally {
      await view.dispose()
      await session.dispose()
    }
  }
)

it('Escape rolls back a live move before a second Escape clears selection', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const id = session.commands.create('rectangle', { x: 100, y: 100 })
  const view = createBoardController(session)

  try {
    view.select([id])
    view.hover({ x: 150, y: 150 })
    await view.begin({ x: 150, y: 150 })
    await view.move({ x: 250, y: 250 })
    await view.escape()
    expect(view.get('selected')).toEqual([id])
    expect(session.projection.get(id)?.x).toBe(100)
    await view.escape()
    expect(view.get('selected')).toEqual([])
  } finally {
    await view.dispose()
    await session.dispose()
  }
})

it('does not open an invisible text editor for structural groups', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const a = session.commands.create('rectangle')
  const b = session.commands.create('ellipse', { x: 300 })
  const group = session.commands.group([a, b])
  const view = createBoardController(session)

  try {
    view.select([group])
    view.editSelected()
    expect(view.get('draft')).toBeNull()
  } finally {
    await view.dispose()
    await session.dispose()
  }
})
