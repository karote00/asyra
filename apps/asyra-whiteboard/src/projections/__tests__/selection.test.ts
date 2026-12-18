import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createSelectionView } from '../selection'

it('shares membership snapshots without reading rows or notifying on field edits', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const a = session.commands.create('rectangle')
    const b = session.commands.create('rectangle')
    const unrelated = session.commands.create('rectangle')

    session.commands.select([a, b])
    const read = vi.spyOn(session.projection, 'get')
    const view = createSelectionView(session.core)
    const notify = vi.fn()
    const field = vi.fn()
    const release = view.subscribe(notify)
    const releaseOther = view.subscribe(vi.fn())
    const stop = session.core.onUIPropertyChange('width', field)
    const initial = view.getValue()

    expect(initial).toEqual([a, b])
    notify.mockClear()
    field.mockClear()
    expect(view.getValue()).toBe(initial)
    expect(createSelectionView(session.core).getValue()).toBe(initial)
    session.core.updateElementProperties([
      { elementId: unrelated, values: { width: 400 } }
    ])
    expect(field).not.toHaveBeenCalled()
    session.core.updateElementProperties([
      { elementId: b, values: { width: 300 } }
    ])
    expect(field).toHaveBeenCalledTimes(1)
    expect(view.getValue()).toBe(initial)
    expect(notify).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
    stop()
    release.unsubscribe()
    releaseOther.unsubscribe()
    session.commands.select([b])
    expect(notify).not.toHaveBeenCalled()
    const reconnect = view.subscribe(notify)

    expect(view.getValue()).toEqual([b])
    expect(session.core.getUIProperty('width')).toBe(300)
    reconnect.unsubscribe()
  } finally {
    await session.dispose()
  }
})
