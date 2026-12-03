import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../../controllers/board'
import { Inspector } from '../inspector'

it('reads only changed fields and releases Core subscriptions on unmount', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const container = document.createElement('div')
  const root = createRoot(container)

  try {
    const a = session.commands.create('rectangle', {
      width: 100,
      fill: '#111111'
    })
    const b = session.commands.create('ellipse', {
      width: 200,
      fill: '#222222'
    })
    const other = session.commands.create('note')

    controller.select([a, b])
    const read = vi.spyOn(session.core, 'getUIProperty')
    const rows = vi.spyOn(session.projection, 'get')
    const subject = session.core.getUIPropertySubject('fill')
    const initial = subject?.observers.length

    await act(async () =>
      root.render(<Inspector session={session} controller={controller} />)
    )

    const field = (name: string) =>
      container.querySelector<HTMLInputElement>(
        'input[aria-label="' + name + '"]'
      )

    expect(field('Width')?.placeholder).toBe('Mixed')
    expect(field('Fill hex')?.placeholder).toBe('Mixed')
    expect(read).toHaveBeenCalledWith('width')
    expect(subject?.observers.length).toBe(Number(initial) + 1)
    read.mockClear()
    rows.mockClear()
    await act(async () => {
      session.commands.update([other], { width: 500 })
    })
    expect(read).not.toHaveBeenCalled()
    expect(rows.mock.calls.filter(([id]) => id === a || id === b)).toHaveLength(
      0
    )
    await act(async () => {
      controller.style({ fill: '#abcdef' })
    })
    expect(field('Fill hex')?.value).toBe('#abcdef')
    expect(read).toHaveBeenCalledWith('fill')
    expect(read).not.toHaveBeenCalledWith('width')
    await act(async () => {
      await session.undo()
    })
    expect(field('Fill hex')?.placeholder).toBe('Mixed')
    await act(async () => root.render(null))
    expect(subject?.observers.length).toBe(initial)
  } finally {
    await act(async () => root.unmount())
    await controller.dispose()
    await session.dispose()
  }
})
