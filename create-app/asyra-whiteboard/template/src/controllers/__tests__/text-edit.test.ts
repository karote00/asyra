import { expect, it } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'

it('prepares transient arrow text without routing, canonical reads or history and commits once', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const id = session.commands.create('arrow', { text: 'Original' })
  const view = createBoardController(session)

  try {
    view.select([id])
    const depth = session.core.getUndoHistoryDepth()

    view.edit()
    expect(session.core.getElementComputedData(id)?.editingText).toBe(true)
    const reads = session.projection.reads,
      routes = session.projection.geometryBuilds,
      labels = session.projection.labelBuilds

    for (const text of ['A', 'AB', 'ABC']) {
      view.draft(text)
      expect(session.projection.get(id)?.text).toBe('Original')
      expect(session.projection.arrowPresentations.get(id)?.label?.text).toBe(
        text
      )
    }

    view.draft('ABC')
    for (let i = 0; i < 20; i++) {
      view.pan(1, 1)
      view.zoom(1 + i / 20, { x: 200, y: 200 })
    }

    expect(session.projection.labelBuilds - labels).toBe(3)
    expect(session.projection.reads).toBe(reads)
    expect(session.projection.geometryBuilds).toBe(routes)
    expect(session.core.isTransactionBoundaryIdle()).toBe(true)
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    view.commitText()
    expect(view.get('draft')).toBeNull()
    expect(session.projection.get(id)?.text).toBe('ABC')
    expect(session.core.getElementComputedData(id)?.editingText).toBe(false)
    expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
    await view.undo()
    expect(session.projection.get(id)?.text).toBe('Original')
    await view.redo()
    expect(session.projection.get(id)?.text).toBe('ABC')
  } finally {
    await view.dispose()
    await session.dispose()
  }
})

it.each(['cancel', 'noop', 'changed', 'removed', 'readonly'])(
  'preserves canonical text and safe editing settlement: %s',
  async (scenario) => {
    const session = createSession()

    await session.start(document.createElement('div'))
    const id = session.commands.create('rectangle', { text: 'Original' })
    const view = createBoardController(session)

    try {
      view.select([id])
      view.edit()
      view.draft(scenario === 'noop' ? 'Original' : 'Draft')
      if (scenario === 'changed') {
        session.commands.update([id], { text: 'Remote' })
      }

      if (scenario === 'removed') {
        session.commands.remove([id])
      }

      if (scenario === 'readonly') {
        await session.setReadOnly(true)
      }

      const depth = session.core.getUndoHistoryDepth()

      if (scenario === 'cancel') {
        await view.cancel()
      } else {
        view.commitText()
      }

      expect(session.core.getUndoHistoryDepth()).toBe(depth)
      if (['changed', 'removed', 'readonly'].includes(scenario)) {
        expect(view.get('draft')?.text).toBe('Draft')
        expect(view.get('draft')?.error).toBeTruthy()
        await view.cancel()
      }

      expect(view.get('draft')).toBeNull()
      const expected = scenario === 'changed' ? 'Remote' : 'Original'

      expect(session.projection.get(id)?.text).toBe(
        scenario === 'removed' ? undefined : expected
      )
    } finally {
      await view.dispose()
      await session.dispose()
    }
  }
)
