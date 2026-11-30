import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createSelectionView } from '../selection'

it('reads only selected changed rows and shares a stable snapshot between consumers', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const a = session.commands.create('rectangle')
    const b = session.commands.create('rectangle')
    const unrelated = session.commands.create('rectangle')
    const read = vi.fn(session.projection.get.bind(session.projection))

    const view = createSelectionView(
      { get: read, subscribe: session.projection.subscribe },
      [a, b]
    )
    const notify = vi.fn()
    const release = view.subscribe(notify)
    const releaseOther = view.subscribe(vi.fn())
    const initial = view.get()

    read.mockClear()
    expect(view.get()).toBe(initial)
    expect(view.get()).toBe(initial)
    expect(read).not.toHaveBeenCalled()
    session.commands.update([unrelated], { width: 400 })
    expect(read).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
    session.commands.update([b], { width: 300 })
    expect(read).toHaveBeenCalledTimes(1)
    expect(view.get()[1]?.width).toBe(300)
    expect(view.get()[0]).toBe(initial[0])
    release()
    releaseOther()
    read.mockClear()
    session.commands.update([b], { width: 320 })
    expect(read).not.toHaveBeenCalled()
    const reconnect = view.subscribe(notify)

    expect(view.get()[1]?.width).toBe(320)
    reconnect()
  } finally {
    await session.dispose()
  }
})
